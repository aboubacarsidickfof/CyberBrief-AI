import "server-only";

import { createOpenAIAiClient } from "@/lib/ai/client";
import { PROMPT_VERSION } from "@/lib/ai/prompts";
import type { AnalyzeSourceInput } from "@/lib/ai/schemas";
import { getServerEnv } from "@/lib/env.server";

import { analyzeSource as runAnalysis, type AnalyzeSourceResult } from "./analyze";
import { createSupabaseAiAnalysisRepository } from "./repository";

/**
 * Point d'entrée serveur de la couche IA.
 *
 * Câble le client OpenAI (`server-only`) et le dépôt Supabase `service_role`
 * sur le cœur testable `analyzeSource()`. Sera appelé par le webhook
 * d'ingestion (Phase 6) et/ou une action d'administration (Phase 7).
 *
 * Sans `OPENAI_API_KEY` ou sans clé secrète Supabase, aucun appel n'est
 * effectué : le résultat est `unavailable` (raison `configuration`).
 */
export async function analyzeSource(input: AnalyzeSourceInput): Promise<AnalyzeSourceResult> {
  let env: ReturnType<typeof getServerEnv>;

  try {
    env = getServerEnv();
  } catch {
    return { status: "unavailable", reason: "configuration" };
  }

  const client = createOpenAIAiClient();

  if (!client) {
    return { status: "unavailable", reason: "configuration" };
  }

  const repository = createSupabaseAiAnalysisRepository();

  if (!repository) {
    return { status: "unavailable", reason: "repository_unavailable" };
  }

  return runAnalysis(input, {
    client,
    repository,
    config: {
      model: env.OPENAI_MODEL,
      promptVersion: PROMPT_VERSION,
      maxAttempts: env.OPENAI_MAX_ATTEMPTS,
      maxOutputTokens: env.OPENAI_MAX_OUTPUT_TOKENS,
      timeoutMs: env.OPENAI_TIMEOUT_MS,
      monthlyBudgetUsd: env.OPENAI_MONTHLY_BUDGET_USD,
      inputPricePerMillionUsd: env.OPENAI_INPUT_PRICE_PER_MTOK,
      outputPricePerMillionUsd: env.OPENAI_OUTPUT_PRICE_PER_MTOK,
      apiKeyForRedaction: env.OPENAI_API_KEY ?? null,
    },
  });
}

export type { AnalyzeSourceResult };
export type { AnalyzeSourceInput };
