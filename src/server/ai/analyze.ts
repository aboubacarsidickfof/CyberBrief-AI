import {
  buildArticleSlug,
  computeAnalysisFingerprint,
  monthStartIso,
  normalizeSourceUrl,
} from "@/lib/ai/fingerprint";
import { estimateCostUsd } from "@/lib/ai/pricing";
import { buildSystemPrompt, buildUserPrompt, createPromptNonce } from "@/lib/ai/prompts";
import { cleanText, sanitizeAnalysisOutput, sanitizeErrorMessage } from "@/lib/ai/sanitize";
import {
  analyzeSourceInputSchema,
  outputSchemaForLevel,
  type AnalysisOutput,
  type AnalyzeSourceInput,
} from "@/lib/ai/schemas";
import type { AiClient, AiGenerationResult } from "@/lib/ai/types";
import type { AiAnalysisLevel, AiAnalysisStatus, CriticalityLevel } from "@/types/database";

/**
 * Orchestration d'une analyse IA, indépendante du fournisseur et de la base.
 *
 * Le cœur (`analyzeSource`) reçoit un client IA et un dépôt par injection :
 * il peut ainsi être vérifié avec des mocks, sans appel réseau ni écriture en
 * base. Le câblage réel (OpenAI + Supabase `service_role`) se trouve dans
 * `analyze-source.ts`.
 *
 * Garanties :
 * - aucun appel si la configuration est absente, si le plafond mensuel est
 *   atteint, si une analyse identique est en cache ou si l'article existe déjà ;
 * - sortie validée par Zod puis nettoyée côté serveur ;
 * - échec après `maxAttempts` → ligne `ai_analyses` en `failed`, jamais d'article ;
 * - article créé uniquement en `pending_review`, sans date de publication ni
 *   validateur (aucune publication automatique possible).
 */

export type NewAiAnalysisRow = {
  article_id: string | null;
  ingest_item_id: string | null;
  level: AiAnalysisLevel;
  status: AiAnalysisStatus;
  content: Record<string, unknown> | null;
  model: string | null;
  prompt_version: string;
  input_tokens: number | null;
  output_tokens: number | null;
  estimated_cost_usd: number | null;
  error_message: string | null;
};

export type AiAnalysisPatch = Partial<
  Pick<NewAiAnalysisRow, "article_id" | "status" | "error_message">
>;

export type ExistingAnalysis = {
  id: string;
  article_id: string | null;
  content: Record<string, unknown> | null;
  model: string | null;
  prompt_version: string;
  created_at: string;
};

export type NewArticleRow = {
  slug: string;
  status: "pending_review";
  criticality: CriticalityLevel;
  source_id: string | null;
  source_url: string;
  source_name: string | null;
  original_locale: string;
  original_title: string;
  original_summary: string | null;
  original_content: string | null;
  image_url: null;
  image_credit: null;
  title: string;
  summary: string | null;
  technical_analysis: string | null;
  deep_analysis: string | null;
  potential_impacts: string[];
  affected_audiences: string[];
  defensive_recommendations: string[];
  reference_links: Array<{ label: string; url: string }>;
  glossary: Array<{ term: string; definition: string }>;
  confirmed_facts: string[];
  hypotheses: string[];
  is_featured: false;
  is_premium: boolean;
  published_at: null;
  created_by: null;
  validated_by: null;
  validated_at: null;
};

export type AiAnalysisRepository = {
  /** Somme des coûts estimés du mois en cours, ou `null` si indisponible. */
  getMonthlySpendUsd(monthStartIso: string): Promise<number | null>;
  findCompletedAnalysisByFingerprint(fingerprint: string): Promise<ExistingAnalysis | null>;
  findArticleBySourceUrl(sourceUrl: string): Promise<{ id: string; status: string } | null>;
  findCategoryIdBySlug(slug: string): Promise<string | null>;
  /** `true` en cas d'erreur de lecture : on considère le slug comme pris. */
  slugExists(slug: string): Promise<boolean>;
  insertAnalysis(row: NewAiAnalysisRow): Promise<{ id: string } | { error: string }>;
  updateAnalysis(id: string, patch: AiAnalysisPatch): Promise<boolean>;
  insertArticle(row: NewArticleRow): Promise<{ id: string } | { error: string }>;
  addArticleCategory(articleId: string, categoryId: string): Promise<boolean>;
};

export type AiRuntimeConfig = {
  model: string;
  promptVersion: string;
  maxAttempts: number;
  maxOutputTokens: number;
  timeoutMs: number;
  monthlyBudgetUsd: number;
  inputPricePerMillionUsd: number;
  outputPricePerMillionUsd: number;
  apiKeyForRedaction?: string | null;
};

export type AnalyzeSourceDeps = {
  client: AiClient;
  repository: AiAnalysisRepository;
  config: AiRuntimeConfig;
  now?: () => Date;
  nonce?: () => string;
};

export type AnalyzeSourceResult =
  | { status: "invalid_input"; issues: string[] }
  | { status: "unavailable"; reason: "configuration" | "repository_unavailable" }
  | { status: "budget_exceeded"; monthSpendUsd: number; budgetUsd: number }
  | { status: "cached"; analysisId: string; articleId: string | null; fingerprint: string }
  | { status: "duplicate"; articleId: string; articleStatus: string }
  | { status: "failed"; analysisId: string | null; error: string; attempts: number }
  | {
      status: "analyzed";
      analysisId: string;
      articleId: string;
      slug: string;
      fingerprint: string;
      estimatedCostUsd: number | null;
      categoryLinked: boolean;
      analysisLinked: boolean;
    };

const MAX_ORIGINAL_CONTENT_CHARS = 4000;
const MAX_SLUG_ATTEMPTS = 5;

function buildRetryPrompt(basePrompt: string, attempt: number, note: string | null): string {
  if (attempt <= 1 || !note) {
    return basePrompt;
  }

  return `${basePrompt}\n\nCorrection demandée (tentative ${attempt}) : ta réponse précédente n'était pas conforme au schéma (${note}). Réponds uniquement avec un JSON strictement valide, sans texte autour.`;
}

function validationNote(error: {
  issues: Array<{ path: PropertyKey[]; message: string }>;
}): string {
  return error.issues
    .slice(0, 3)
    .map((issue) => `${issue.path.map(String).join(".") || "sortie"} : ${issue.message}`)
    .join(" ; ")
    .slice(0, 300);
}

function addTokens(total: number | null, value: number | null): number | null {
  return value === null ? total : (total ?? 0) + value;
}

async function chooseSlug(
  repository: AiAnalysisRepository,
  title: string,
  fingerprint: string,
): Promise<string> {
  for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt += 1) {
    const candidate = buildArticleSlug(title, fingerprint, attempt);

    if (!(await repository.slugExists(candidate))) {
      return candidate;
    }
  }

  return buildArticleSlug(title, fingerprint, MAX_SLUG_ATTEMPTS);
}

export async function analyzeSource(
  input: AnalyzeSourceInput,
  deps: AnalyzeSourceDeps,
): Promise<AnalyzeSourceResult> {
  const parsedInput = analyzeSourceInputSchema.safeParse(input);

  if (!parsedInput.success) {
    return {
      status: "invalid_input",
      issues: parsedInput.error.issues
        .slice(0, 5)
        .map((issue) => `${issue.path.join(".")} : ${issue.message}`),
    };
  }

  const source = parsedInput.data;
  const sourceUrl = normalizeSourceUrl(source.sourceUrl);
  const { repository, client, config } = deps;
  const now = deps.now ?? (() => new Date());

  const fingerprint = computeAnalysisFingerprint({
    sourceUrl,
    originalTitle: source.originalTitle,
    originalSummary: source.originalSummary,
    originalContent: source.originalContent,
    level: source.level,
    model: config.model,
    promptVersion: config.promptVersion,
  });

  // 1. Plafond mensuel avant tout appel.
  const monthSpendUsd = await repository.getMonthlySpendUsd(monthStartIso(now()));

  if (monthSpendUsd === null) {
    return { status: "unavailable", reason: "repository_unavailable" };
  }

  if (monthSpendUsd >= config.monthlyBudgetUsd) {
    return {
      status: "budget_exceeded",
      monthSpendUsd,
      budgetUsd: config.monthlyBudgetUsd,
    };
  }

  // 2. Cache par empreinte (aucun appel si analyse identique déjà réussie).
  const cached = await repository.findCompletedAnalysisByFingerprint(fingerprint);

  // Une analyse sans article vient d'un traitement interrompu : elle ne vaut pas
  // cache, sinon l'article ne serait jamais créé.
  if (cached?.article_id) {
    return {
      status: "cached",
      analysisId: cached.id,
      articleId: cached.article_id,
      fingerprint,
    };
  }

  // 3. Doublon de source (article déjà créé, quel que soit son statut).
  const existingArticle = await repository.findArticleBySourceUrl(sourceUrl);

  if (existingArticle) {
    return {
      status: "duplicate",
      articleId: existingArticle.id,
      articleStatus: existingArticle.status,
    };
  }

  // 4. Appels bornés avec validation Zod de chaque sortie.
  const schema = outputSchemaForLevel(source.level);
  const systemPrompt = buildSystemPrompt(source.level);
  const baseUserPrompt = buildUserPrompt(
    { ...source, sourceUrl },
    (deps.nonce ?? createPromptNonce)(),
  );

  let attempts = 0;
  let lastGeneration: AiGenerationResult | null = null;
  let lastError: unknown = null;
  let lastNote: string | null = null;
  let validOutput: AnalysisOutput | null = null;
  // Cumul sur toutes les tentatives : chaque réponse reçue est facturée.
  let inputTokens: number | null = null;
  let outputTokens: number | null = null;

  for (let attempt = 1; attempt <= config.maxAttempts; attempt += 1) {
    attempts = attempt;

    try {
      const generation = await client.generate({
        model: config.model,
        systemPrompt,
        userPrompt: buildRetryPrompt(baseUserPrompt, attempt, lastNote),
        schema,
        schemaName: "cyberbrief_analysis",
        maxOutputTokens: config.maxOutputTokens,
        timeoutMs: config.timeoutMs,
      });

      lastGeneration = generation;
      inputTokens = addTokens(inputTokens, generation.inputTokens);
      outputTokens = addTokens(outputTokens, generation.outputTokens);

      const validation = schema.safeParse(generation.parsed);

      if (validation.success) {
        validOutput = validation.data as AnalysisOutput;
        break;
      }

      lastNote = validationNote(validation.error);
      lastError = new Error(`Sortie IA non conforme : ${lastNote}`);
    } catch (error) {
      lastError = error;
      lastNote = null;
    }
  }

  const estimatedCostUsd = estimateCostUsd(
    { inputTokens, outputTokens },
    {
      inputPerMillionUsd: config.inputPricePerMillionUsd,
      outputPerMillionUsd: config.outputPricePerMillionUsd,
    },
  );
  const modelUsed = lastGeneration?.model ?? config.model;

  if (!validOutput) {
    const errorMessage = sanitizeErrorMessage(lastError, config.apiKeyForRedaction);
    const failed = await repository.insertAnalysis({
      article_id: null,
      ingest_item_id: source.ingestItemId ?? null,
      level: source.level,
      status: "failed",
      content: null,
      model: modelUsed,
      prompt_version: config.promptVersion,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      estimated_cost_usd: estimatedCostUsd,
      error_message: errorMessage,
    });

    return {
      status: "failed",
      analysisId: "id" in failed ? failed.id : null,
      error: errorMessage,
      attempts,
    };
  }

  // 5. Nettoyage défensif et traçabilité de l'analyse.
  const rawText = [
    source.sourceUrl,
    source.originalTitle,
    source.originalSummary ?? "",
    source.originalContent ?? "",
  ].join("\n");

  const sanitized = sanitizeAnalysisOutput(validOutput, {
    sourceUrl,
    rawText,
    fallbackTitle: source.originalTitle,
    level: source.level,
  });

  const analysisInsert = await repository.insertAnalysis({
    article_id: null,
    ingest_item_id: source.ingestItemId ?? null,
    level: source.level,
    status: "completed",
    content: {
      fingerprint,
      output: sanitized.output,
      references: sanitized.references,
      cve_ids: sanitized.cveIds,
      dropped: {
        references: sanitized.droppedReferences,
        cve_ids: sanitized.droppedCveIds,
      },
      provider_request_id: lastGeneration?.providerRequestId ?? null,
    },
    model: modelUsed,
    prompt_version: config.promptVersion,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    estimated_cost_usd: estimatedCostUsd,
    error_message: null,
  });

  if ("error" in analysisInsert) {
    return { status: "unavailable", reason: "repository_unavailable" };
  }

  // 6. Article brouillon soumis à validation humaine — jamais publié ici.
  const slug = await chooseSlug(repository, sanitized.output.title, fingerprint);
  const originalSummary = source.originalSummary?.trim();

  const articleInsert = await repository.insertArticle({
    slug,
    status: "pending_review",
    criticality: sanitized.output.criticality,
    source_id: source.sourceId ?? null,
    source_url: sourceUrl,
    source_name: source.sourceName?.trim() || null,
    original_locale: source.originalLocale,
    original_title: cleanText(source.originalTitle, 500),
    original_summary: originalSummary ? cleanText(originalSummary, 5000) : null,
    original_content: source.originalContent
      ? cleanText(source.originalContent, MAX_ORIGINAL_CONTENT_CHARS)
      : null,
    image_url: null,
    image_credit: null,
    title: sanitized.output.title,
    summary: sanitized.output.summary || null,
    technical_analysis: sanitized.output.technical_analysis,
    deep_analysis: sanitized.output.deep_analysis,
    potential_impacts: sanitized.output.potential_impacts,
    affected_audiences: sanitized.output.affected_audiences,
    defensive_recommendations: sanitized.output.defensive_recommendations,
    reference_links: sanitized.references,
    glossary: sanitized.output.glossary,
    confirmed_facts: sanitized.output.confirmed_facts,
    hypotheses: sanitized.output.hypotheses,
    is_featured: false,
    is_premium: source.level === "deep_analysis",
    published_at: null,
    created_by: null,
    validated_by: null,
    validated_at: null,
  });

  if ("error" in articleInsert) {
    const errorMessage = sanitizeErrorMessage(
      `Création de l'article impossible : ${articleInsert.error}`,
      config.apiKeyForRedaction,
    );

    await repository.updateAnalysis(analysisInsert.id, {
      status: "failed",
      error_message: errorMessage,
    });

    return {
      status: "failed",
      analysisId: analysisInsert.id,
      error: errorMessage,
      attempts,
    };
  }

  const analysisLinked = await repository.updateAnalysis(analysisInsert.id, {
    article_id: articleInsert.id,
  });

  let categoryLinked = false;

  if (sanitized.output.category_slug) {
    const categoryId = await repository.findCategoryIdBySlug(sanitized.output.category_slug);

    if (categoryId) {
      categoryLinked = await repository.addArticleCategory(articleInsert.id, categoryId);
    }
  }

  return {
    status: "analyzed",
    analysisId: analysisInsert.id,
    articleId: articleInsert.id,
    slug,
    fingerprint,
    estimatedCostUsd,
    categoryLinked,
    analysisLinked,
  };
}
