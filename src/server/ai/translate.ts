import { monthStartIso } from "@/lib/ai/fingerprint";
import { estimateCostUsd } from "@/lib/ai/pricing";
import { createPromptNonce } from "@/lib/ai/prompts";
import { sanitizeErrorMessage } from "@/lib/ai/sanitize";
import {
  buildTranslationPrompt,
  checkTranslation,
  TRANSLATION_PROMPT_VERSION,
  TRANSLATION_SYSTEM_PROMPT,
  translationOutputSchema,
  type TranslationOutput,
} from "@/lib/ai/translation";
import type { AiClient, AiGenerationResult } from "@/lib/ai/types";
import type { PrepareTranslationRequest } from "@/lib/validation/admin-translations";
import { traced } from "@/server/admin/log";
import { computeSourceFingerprint, type TranslationRepository } from "@/server/admin/translation";
import type { AiAnalysisRow, ArticleRow } from "@/types/database";

import type { AiRuntimeConfig } from "./analyze";

/**
 * Brouillon de traduction anglaise préparé par l'IA, à la demande d'un
 * administrateur (client IA et dépôt injectés).
 *
 * - Un clic vaut un seul appel, sans nouvelle tentative, compté dans le plafond
 *   même s'il échoue.
 * - Le brouillon doit être complet et reste `pending_review` : seul un
 *   administrateur le publie. Une traduction en ligne n'est jamais remplacée.
 */

export type TranslateRepository = TranslationRepository & {
  getArticle(
    id: string,
  ): Promise<{ status: "ok"; article: ArticleRow } | { status: "not_found" | "error" }>;
  getMonthlySpendUsd(monthStartIso: string): Promise<number | null>;
  insertAnalysis(
    row: Omit<AiAnalysisRow, "id" | "created_at" | "validated_by" | "validated_at">,
  ): Promise<boolean>;
};

export type TranslateArticleResult = {
  status:
    | "ok"
    | "not_found"
    | "invalid_status"
    | "published"
    | "conflict"
    | "budget_exceeded"
    | "failed"
    | "unavailable";
};

type TranslateDeps = {
  client: AiClient;
  repository: TranslateRepository;
  config: AiRuntimeConfig;
  actorId: string;
  now?: () => Date;
};

export async function translateArticle(
  { articleId, version }: PrepareTranslationRequest,
  { client, repository, config, actorId, now = () => new Date() }: TranslateDeps,
): Promise<TranslateArticleResult> {
  const [found, existing, monthSpendUsd] = await Promise.all([
    repository.getArticle(articleId),
    repository.getTranslation(articleId),
    repository.getMonthlySpendUsd(monthStartIso(now())),
  ]);

  if (found.status === "not_found") {
    return { status: "not_found" };
  }

  if (found.status !== "ok" || existing.status !== "ok" || monthSpendUsd === null) {
    return { status: "unavailable" };
  }

  const { article } = found;

  if (article.status === "rejected" || article.status === "archived") {
    return { status: "invalid_status" };
  }

  if ((existing.translation?.updated_at ?? null) !== version) {
    return { status: "conflict" };
  }

  if (existing.translation?.status === "published") {
    return { status: "published" };
  }

  if (monthSpendUsd >= config.monthlyBudgetUsd) {
    return { status: "budget_exceeded" };
  }

  let generation: AiGenerationResult | null = null;
  let content: TranslationOutput | null = null;
  let failure: unknown = null;

  try {
    generation = await client.generate({
      model: config.model,
      systemPrompt: TRANSLATION_SYSTEM_PROMPT,
      userPrompt: buildTranslationPrompt(article, createPromptNonce()),
      schema: translationOutputSchema,
      schemaName: "cyberbrief_translation",
      maxOutputTokens: config.maxOutputTokens,
      timeoutMs: config.timeoutMs,
    });
    const parsed = translationOutputSchema.safeParse(generation.parsed);
    const checked = parsed.success
      ? checkTranslation(article, parsed.data)
      : { ok: false as const, issue: "réponse hors schéma" };

    if (checked.ok) {
      content = checked.content;
    } else {
      failure = `Traduction non conforme : ${checked.issue}`;
    }
  } catch (error) {
    failure = error;
  }

  const inputTokens = generation?.inputTokens ?? null;
  const outputTokens = generation?.outputTokens ?? null;
  const counted = await repository.insertAnalysis({
    article_id: articleId,
    ingest_item_id: null,
    level: "translation",
    status: content ? "completed" : "failed",
    content: null,
    model: generation?.model ?? config.model,
    prompt_version: TRANSLATION_PROMPT_VERSION,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    estimated_cost_usd: estimateCostUsd(
      { inputTokens, outputTokens },
      {
        inputPerMillionUsd: config.inputPricePerMillionUsd,
        outputPerMillionUsd: config.outputPricePerMillionUsd,
      },
    ),
    error_message: content ? null : sanitizeErrorMessage(failure, config.apiKeyForRedaction),
  });

  if (!content) {
    return { status: "failed" };
  }

  if (!counted) {
    return { status: "unavailable" };
  }

  const draft = content;

  return traced(
    repository,
    {
      actor_id: actorId,
      action: "translation.prepare",
      entity_type: "article",
      entity_id: articleId,
      metadata: { locale: "en" },
    },
    () =>
      repository.saveTranslation(articleId, version, {
        ...draft,
        status: "pending_review",
        source_fingerprint: computeSourceFingerprint(article),
        translated_by: actorId,
        validated_by: null,
        validated_at: null,
      }),
  );
}
