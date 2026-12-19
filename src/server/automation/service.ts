import "server-only";

import { verifyExternalUrl } from "@/lib/security/url-verification";
import { analyzeSource } from "@/server/ai/analyze-source";

import { ingestAutomationItem, type AutomationIngestResult } from "./ingest";
import { recordAutomationLog, type RecordAutomationLogResult } from "./logs";
import { createSupabaseAutomationRepository } from "./repository";

/**
 * Câblage serveur des webhooks d'automatisation (Phase 6) : dépôt
 * `service_role`, vérification anti-SSRF réelle et couche IA configurée
 * (OpenAI ou Ollama local). Sans dépôt Supabase, aucune écriture n'a lieu et
 * la route répond `503 service_unavailable`.
 */

export async function handleAutomationIngest(payload: unknown): Promise<AutomationIngestResult> {
  const repository = createSupabaseAutomationRepository();

  if (!repository) {
    return { status: "unavailable" };
  }

  return ingestAutomationItem(payload, {
    repository,
    analyze: analyzeSource,
    verifyUrl: verifyExternalUrl,
  });
}

export async function handleAutomationLog(payload: unknown): Promise<RecordAutomationLogResult> {
  const repository = createSupabaseAutomationRepository();

  if (!repository) {
    return { status: "unavailable" };
  }

  return recordAutomationLog(payload, { repository });
}
