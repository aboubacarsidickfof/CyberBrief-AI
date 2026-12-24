import { computeUrlHash, normalizeSourceUrl, sha256Hex } from "@/lib/ai/fingerprint";
import type { AnalyzeSourceInput } from "@/lib/ai/schemas";
import {
  ingestPayloadSchema,
  resolveAnalysisLevel,
  type IngestPayload,
} from "@/lib/automation/schemas";
import type {
  UrlVerificationFailureReason,
  UrlVerificationResult,
} from "@/lib/security/url-verification";
import type { AnalyzeSourceResult } from "@/server/ai/analyze";
import type { AiAnalysisLevel, IngestStatus } from "@/types/database";

/**
 * Cœur de l'ingestion automatisée (Phase 6), indépendant de Supabase et du
 * réseau : reçoit le dépôt, la vérification d'URL et `analyzeSource` par
 * injection pour être vérifié sans écriture ni appel réel.
 *
 * Déroulé :
 * 1. validation Zod stricte de la charge utile ;
 * 2. source active requise ;
 * 3. idempotence par `url_hash` (URL normalisée) : un élément déjà traité
 *    n'entraîne ni nouvelle analyse ni doublon ;
 * 4. vérification anti-SSRF de l'URL source ;
 * 5. création (ou reprise d'un échec ou d'un traitement abandonné) de `ingest_items` en `processing` ;
 * 6. appel de `analyzeSource()` (article créé uniquement en `pending_review`) ;
 * 7. mise à jour de `ingest_items` selon le résultat.
 */

export type AutomationSource = {
  id: string;
  slug: string;
  name: string;
  isActive: boolean;
};

export type SourceLookupResult =
  { status: "ok"; source: AutomationSource } | { status: "not_found" } | { status: "error" };

export type AutomationIngestItem = {
  id: string;
  status: IngestStatus;
  articleId: string | null;
  attempts: number;
  /** Début (ISO) de la dernière tentative de traitement. */
  processingStartedAt: string;
};

export type NewIngestItemRow = {
  source_id: string | null;
  external_id: string | null;
  canonical_url: string;
  url_hash: string;
  content_hash: string | null;
  title: string;
  excerpt: string | null;
  raw_payload: Record<string, unknown> | null;
  status: "processing";
  attempts: number;
};

export type IngestItemPatch = {
  status?: IngestStatus;
  article_id?: string | null;
  error_message?: string | null;
  processed_at?: string | null;
  attempts?: number;
  title?: string;
  excerpt?: string | null;
  content_hash?: string | null;
  raw_payload?: Record<string, unknown> | null;
};

export type AutomationIngestRepository = {
  findSourceBySlug(slug: string): Promise<SourceLookupResult>;
  findIngestItemByUrlHash(
    urlHash: string,
  ): Promise<
    { status: "ok"; item: AutomationIngestItem } | { status: "not_found" } | { status: "error" }
  >;
  insertIngestItem(
    row: NewIngestItemRow,
  ): Promise<{ status: "created"; id: string } | { status: "duplicate" } | { status: "error" }>;
  /**
   * Réserve un élément pour une nouvelle tentative, seulement si son statut et
   * son nombre de tentatives n'ont pas changé depuis la lecture (`lost` sinon).
   */
  claimIngestItem(
    expected: Pick<AutomationIngestItem, "id" | "status" | "attempts">,
    patch: IngestItemPatch,
  ): Promise<"claimed" | "lost" | "error">;
  updateIngestItem(id: string, patch: IngestItemPatch): Promise<boolean>;
};

export type AutomationValidationIssue = { path: string; message: string };

export type AutomationIngestResult =
  | { status: "invalid_payload"; issues: AutomationValidationIssue[] }
  | { status: "source_unavailable"; message: string }
  | { status: "url_rejected"; reason: UrlVerificationFailureReason; message: string }
  | {
      status: "duplicate";
      ingestItemId: string;
      ingestStatus: IngestStatus;
      articleId: string | null;
    }
  | {
      status: "processed";
      ingestItemId: string;
      articleId: string | null;
      analysisId: string;
      cached: boolean;
      slug: string | null;
      estimatedCostUsd: number | null;
    }
  | { status: "failed"; ingestItemId: string; error: string; analysisId: string | null }
  | { status: "unavailable" };

export type AutomationIngestDeps = {
  repository: AutomationIngestRepository;
  analyze: (input: AnalyzeSourceInput) => Promise<AnalyzeSourceResult>;
  verifyUrl: (url: string) => Promise<UrlVerificationResult>;
  now?: () => Date;
};

const MAX_MESSAGE_LENGTH = 500;

/**
 * Au-delà de ce délai, un élément `processing` est considéré comme abandonné
 * (arrêt du serveur, délai d'exécution dépassé). Doit rester supérieur à la
 * durée maximale d'une analyse : 3 tentatives de 120 s (`env.server.ts`).
 */
const STALE_PROCESSING_MS = 15 * 60_000;

/** Début de la dernière tentative : `raw_payload`, sinon date de réception. */
export function resolveProcessingStartedAt(rawPayload: unknown, receivedAt: string): string {
  if (typeof rawPayload === "object" && rawPayload !== null) {
    const value = (rawPayload as Record<string, unknown>).processingStartedAt;

    if (typeof value === "string" && !Number.isNaN(Date.parse(value))) {
      return value;
    }
  }

  return receivedAt;
}

/** Traitement interrompu : resté en `processing` au-delà du délai de reprise. */
export function isIngestStuck(status: IngestStatus, startedAt: string, now: Date): boolean {
  return status === "processing" && now.getTime() - Date.parse(startedAt) > STALE_PROCESSING_MS;
}

function canResume(item: AutomationIngestItem, now: Date): boolean {
  if (item.status === "failed" || item.status === "rejected") {
    return true;
  }

  return isIngestStuck(item.status, item.processingStartedAt, now);
}

export function describeUrlVerificationFailure(reason: UrlVerificationFailureReason): string {
  switch (reason) {
    case "invalid_url":
      return "URL invalide.";
    case "protocol_not_allowed":
      return "Seules les URL HTTPS sont acceptées.";
    case "credentials_not_allowed":
      return "Les identifiants intégrés à l'URL sont interdits.";
    case "port_not_allowed":
      return "Port non autorisé (443 uniquement).";
    case "blocked_hostname":
      return "Hôte local ou interne interdit.";
    case "dns_failure":
      return "Résolution DNS impossible.";
    case "private_address":
      return "Adresse réseau privée ou réservée interdite.";
    case "timeout":
      return "Délai de vérification de l'URL dépassé.";
    case "too_many_redirects":
      return "Trop de redirections.";
    case "redirect_invalid":
      return "Redirection invalide.";
    case "response_too_large":
      return "Réponse trop volumineuse.";
    case "request_failed":
      return "Vérification de l'URL impossible.";
  }
}

function toValidationIssues(error: {
  issues: Array<{ path: PropertyKey[]; message: string }>;
}): AutomationValidationIssue[] {
  return error.issues.slice(0, 10).map((issue) => ({
    path: issue.path.map(String).join(".") || "body",
    message: issue.message,
  }));
}

function cleanOptionalText(value: string | null | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function buildRawPayload(
  payload: IngestPayload,
  level: AiAnalysisLevel,
  processingStartedAt: string,
): Record<string, unknown> {
  return {
    kind: payload.kind,
    analysisLevel: level,
    originalLocale: payload.originalLocale,
    publishedAt: payload.publishedAt ?? null,
    hasContent: Boolean(payload.content && payload.content.trim().length > 0),
    cveIds: [...new Set(payload.cveIds)],
    processingStartedAt,
  };
}

function truncateMessage(value: string): string {
  return value.slice(0, MAX_MESSAGE_LENGTH);
}

function duplicateResult(item: AutomationIngestItem): AutomationIngestResult {
  return {
    status: "duplicate",
    ingestItemId: item.id,
    ingestStatus: item.status,
    articleId: item.articleId,
  };
}

/** Une requête concurrente a pris l'élément en charge : renvoie son état actuel. */
async function duplicateAfterRace(
  repository: AutomationIngestRepository,
  urlHash: string,
): Promise<AutomationIngestResult> {
  const raced = await repository.findIngestItemByUrlHash(urlHash);

  return raced.status === "ok" ? duplicateResult(raced.item) : { status: "unavailable" };
}

export async function ingestAutomationItem(
  payload: unknown,
  deps: AutomationIngestDeps,
): Promise<AutomationIngestResult> {
  const parsed = ingestPayloadSchema.safeParse(payload);

  if (!parsed.success) {
    return { status: "invalid_payload", issues: toValidationIssues(parsed.error) };
  }

  const data = parsed.data;
  const { repository } = deps;
  const now = deps.now ?? (() => new Date());

  const sourceLookup = await repository.findSourceBySlug(data.sourceSlug);

  if (sourceLookup.status === "error") {
    return { status: "unavailable" };
  }

  if (sourceLookup.status === "not_found") {
    return { status: "source_unavailable", message: "Source inconnue." };
  }

  const source = sourceLookup.source;

  if (!source.isActive) {
    return { status: "source_unavailable", message: "Source inactive." };
  }

  const canonicalUrl = normalizeSourceUrl(data.url);
  const urlHash = computeUrlHash(canonicalUrl);
  const existing = await repository.findIngestItemByUrlHash(urlHash);

  if (existing.status === "error") {
    return { status: "unavailable" };
  }

  let resumeItem: AutomationIngestItem | null = null;

  if (existing.status === "ok") {
    if (canResume(existing.item, now())) {
      resumeItem = existing.item;
    } else {
      return duplicateResult(existing.item);
    }
  }

  let verification: UrlVerificationResult;

  try {
    verification = await deps.verifyUrl(canonicalUrl);
  } catch {
    verification = { ok: false, reason: "request_failed" };
  }

  if (!verification.ok) {
    return {
      status: "url_rejected",
      reason: verification.reason,
      message: describeUrlVerificationFailure(verification.reason),
    };
  }

  const title = data.title;
  const excerpt = cleanOptionalText(data.excerpt);
  const content = cleanOptionalText(data.content);
  const externalId = cleanOptionalText(data.externalId);
  const level = resolveAnalysisLevel(data);
  const rawPayload = buildRawPayload(data, level, now().toISOString());
  const contentHash = sha256Hex(
    [title, excerpt ?? "", content ?? ""]
      .map((value) => value.replace(/\s+/g, " ").trim())
      .join("\n"),
  );

  let ingestItemId: string;
  let attempts: number;

  if (resumeItem) {
    attempts = resumeItem.attempts + 1;
    const claim = await repository.claimIngestItem(resumeItem, {
      status: "processing",
      attempts,
      error_message: null,
      processed_at: null,
      title,
      excerpt,
      content_hash: contentHash,
      raw_payload: rawPayload,
    });

    if (claim === "lost") {
      return duplicateAfterRace(repository, urlHash);
    }

    if (claim === "error") {
      return { status: "unavailable" };
    }

    ingestItemId = resumeItem.id;
  } else {
    attempts = 1;
    const inserted = await repository.insertIngestItem({
      source_id: source.id,
      external_id: externalId,
      canonical_url: canonicalUrl,
      url_hash: urlHash,
      content_hash: contentHash,
      title,
      excerpt,
      raw_payload: rawPayload,
      status: "processing",
      attempts,
    });

    if (inserted.status === "error") {
      return { status: "unavailable" };
    }

    if (inserted.status === "duplicate") {
      return duplicateAfterRace(repository, urlHash);
    }

    ingestItemId = inserted.id;
  }

  let publishedAt: string | null = null;

  if (data.publishedAt) {
    try {
      publishedAt = new Date(data.publishedAt).toISOString();
    } catch {
      publishedAt = null;
    }
  }

  const analysisInput: AnalyzeSourceInput = {
    sourceUrl: canonicalUrl,
    sourceId: source.id,
    sourceName: source.name,
    externalId,
    ingestItemId,
    originalLocale: data.originalLocale,
    originalTitle: title,
    originalSummary: excerpt,
    originalContent: content,
    publishedAt,
    level,
  };

  let analysis: AnalyzeSourceResult;

  try {
    analysis = await deps.analyze(analysisInput);
  } catch {
    analysis = {
      status: "failed",
      analysisId: null,
      error: "Erreur interne de l'analyse.",
      attempts: 0,
    };
  }

  const processedAt = now().toISOString();

  switch (analysis.status) {
    case "analyzed": {
      await repository.updateIngestItem(ingestItemId, {
        status: "processed",
        article_id: analysis.articleId,
        error_message: null,
        processed_at: processedAt,
      });

      return {
        status: "processed",
        ingestItemId,
        articleId: analysis.articleId,
        analysisId: analysis.analysisId,
        cached: false,
        slug: analysis.slug,
        estimatedCostUsd: analysis.estimatedCostUsd,
      };
    }

    case "cached": {
      await repository.updateIngestItem(ingestItemId, {
        status: "processed",
        article_id: analysis.articleId,
        error_message: null,
        processed_at: processedAt,
      });

      return {
        status: "processed",
        ingestItemId,
        articleId: analysis.articleId,
        analysisId: analysis.analysisId,
        cached: true,
        slug: null,
        estimatedCostUsd: null,
      };
    }

    case "duplicate": {
      await repository.updateIngestItem(ingestItemId, {
        status: "duplicate",
        article_id: analysis.articleId,
        error_message: null,
        processed_at: processedAt,
      });

      return {
        status: "duplicate",
        ingestItemId,
        ingestStatus: "duplicate",
        articleId: analysis.articleId,
      };
    }

    case "failed": {
      const error = truncateMessage(analysis.error || "Analyse échouée.");

      await repository.updateIngestItem(ingestItemId, {
        status: "failed",
        error_message: error,
        processed_at: processedAt,
      });

      return { status: "failed", ingestItemId, error, analysisId: analysis.analysisId };
    }

    case "invalid_input": {
      const error = truncateMessage(
        `Entrée d'analyse invalide : ${analysis.issues.slice(0, 3).join(" ; ")}`,
      );

      await repository.updateIngestItem(ingestItemId, {
        status: "failed",
        error_message: error,
        processed_at: processedAt,
      });

      return { status: "failed", ingestItemId, error, analysisId: null };
    }

    case "budget_exceeded": {
      const error = truncateMessage(
        `Plafond mensuel d'analyse atteint (${analysis.monthSpendUsd} / ${analysis.budgetUsd} USD).`,
      );

      await repository.updateIngestItem(ingestItemId, {
        status: "failed",
        error_message: error,
        processed_at: processedAt,
      });

      return { status: "failed", ingestItemId, error, analysisId: null };
    }

    case "unavailable": {
      await repository.updateIngestItem(ingestItemId, {
        status: "failed",
        error_message: `analysis_unavailable:${analysis.reason}`,
        processed_at: processedAt,
      });

      return { status: "unavailable" };
    }
  }
}
