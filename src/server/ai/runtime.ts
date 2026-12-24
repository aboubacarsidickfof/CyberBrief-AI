import "server-only";

import { createConfiguredAiClient, getConfiguredAiModel } from "@/lib/ai/client";
import type { AiClient } from "@/lib/ai/types";
import { getServerEnv } from "@/lib/env.server";

import type { AiRuntimeConfig } from "./analyze";

/** Fournisseur IA et limites configurés, ou `null` sans configuration valide. */
export function getAiRuntime(
  promptVersion: string,
): { client: AiClient; config: AiRuntimeConfig } | null {
  let env: ReturnType<typeof getServerEnv>;

  try {
    env = getServerEnv();
  } catch {
    return null;
  }

  const client = createConfiguredAiClient();

  if (!client) {
    return null;
  }

  const isLocalOllama = env.AI_PROVIDER === "ollama";

  return {
    client,
    config: {
      model: getConfiguredAiModel(),
      promptVersion,
      maxAttempts: env.OPENAI_MAX_ATTEMPTS,
      maxOutputTokens: env.OPENAI_MAX_OUTPUT_TOKENS,
      timeoutMs: env.OPENAI_TIMEOUT_MS,
      monthlyBudgetUsd: env.OPENAI_MONTHLY_BUDGET_USD,
      inputPricePerMillionUsd: isLocalOllama ? 0 : env.OPENAI_INPUT_PRICE_PER_MTOK,
      outputPricePerMillionUsd: isLocalOllama ? 0 : env.OPENAI_OUTPUT_PRICE_PER_MTOK,
      apiKeyForRedaction: isLocalOllama ? null : (env.OPENAI_API_KEY ?? null),
    },
  };
}
