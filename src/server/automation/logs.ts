import { logPayloadSchema } from "@/lib/automation/schemas";
import type { AutomationStatus } from "@/types/database";

import type { AutomationValidationIssue, SourceLookupResult } from "./ingest";

/**
 * Cœur de l'enregistrement des journaux d'automatisation n8n (Phase 6),
 * testable avec un dépôt simulé. Les lignes `automation_logs` sont en écriture
 * `service_role` uniquement (lecture admin).
 */

export type NewAutomationLogRow = {
  run_id: string;
  workflow_name: string;
  step: string | null;
  status: AutomationStatus;
  source_id: string | null;
  ingest_item_id: string | null;
  article_id: string | null;
  message: string | null;
  error_details: Record<string, unknown> | null;
  duration_ms: number | null;
};

export type AutomationLogRepository = {
  findSourceBySlug(slug: string): Promise<SourceLookupResult>;
  recordExists(
    table: "ingest_items" | "articles",
    id: string,
  ): Promise<{ status: "ok"; exists: boolean } | { status: "error" }>;
  insertAutomationLog(
    row: NewAutomationLogRow,
  ): Promise<{ status: "created"; id: number } | { status: "error" }>;
};

export type RecordAutomationLogResult =
  | { status: "invalid_payload"; issues: AutomationValidationIssue[] }
  | { status: "recorded"; id: number }
  | { status: "unavailable" };

export async function recordAutomationLog(
  payload: unknown,
  deps: { repository: AutomationLogRepository },
): Promise<RecordAutomationLogResult> {
  const parsed = logPayloadSchema.safeParse(payload);

  if (!parsed.success) {
    return {
      status: "invalid_payload",
      issues: parsed.error.issues.slice(0, 10).map((issue) => ({
        path: issue.path.map(String).join(".") || "body",
        message: issue.message,
      })),
    };
  }

  const data = parsed.data;
  const { repository } = deps;
  const issues: AutomationValidationIssue[] = [];

  let sourceId: string | null = null;

  if (data.sourceSlug) {
    const source = await repository.findSourceBySlug(data.sourceSlug);

    if (source.status === "error") {
      return { status: "unavailable" };
    }

    if (source.status === "not_found") {
      issues.push({ path: "sourceSlug", message: "Source inconnue." });
    } else {
      sourceId = source.source.id;
    }
  }

  let ingestItemId: string | null = null;

  if (data.ingestItemId) {
    const result = await repository.recordExists("ingest_items", data.ingestItemId);

    if (result.status === "error") {
      return { status: "unavailable" };
    }

    if (!result.exists) {
      issues.push({ path: "ingestItemId", message: "Élément ingéré inconnu." });
    } else {
      ingestItemId = data.ingestItemId;
    }
  }

  let articleId: string | null = null;

  if (data.articleId) {
    const result = await repository.recordExists("articles", data.articleId);

    if (result.status === "error") {
      return { status: "unavailable" };
    }

    if (!result.exists) {
      issues.push({ path: "articleId", message: "Article inconnu." });
    } else {
      articleId = data.articleId;
    }
  }

  if (issues.length > 0) {
    return { status: "invalid_payload", issues };
  }

  const inserted = await repository.insertAutomationLog({
    run_id: data.runId,
    workflow_name: data.workflowName,
    step: data.step ? data.step : null,
    status: data.status,
    source_id: sourceId,
    ingest_item_id: ingestItemId,
    article_id: articleId,
    message: data.message ? data.message : null,
    error_details: data.errorDetails ?? null,
    duration_ms: data.durationMs ?? null,
  });

  if (inserted.status === "error") {
    return { status: "unavailable" };
  }

  return { status: "recorded", id: inserted.id };
}
