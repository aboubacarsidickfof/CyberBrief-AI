import "server-only";

import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";

import { getServerEnv } from "@/lib/env.server";

import { createOllamaAiClient, DEFAULT_OLLAMA_BASE_URL } from "./ollama";
import type { AiClient } from "./types";

/**
 * Clients IA côté serveur uniquement.
 *
 * - `server-only` empêche tout import depuis un composant client.
 * - Fournisseur `openai` : Responses API, `maxRetries: 0` (les tentatives sont
 *   pilotées et journalisées par notre orchestration), `store: false`, aucun
 *   appel sans `OPENAI_API_KEY`.
 * - Fournisseur `ollama` : API locale `/api/chat`, sans clé ni coût.
 */

export type AiProvider = "openai" | "ollama";

let cachedClient: { apiKey: string; baseURL: string | null; client: OpenAI } | null = null;

function getOpenAIClient(): OpenAI | null {
  const env = getServerEnv();

  if (!env.OPENAI_API_KEY) {
    return null;
  }

  const baseURL = env.OPENAI_BASE_URL ?? null;

  if (
    cachedClient &&
    cachedClient.apiKey === env.OPENAI_API_KEY &&
    cachedClient.baseURL === baseURL
  ) {
    return cachedClient.client;
  }

  const client = new OpenAI({
    apiKey: env.OPENAI_API_KEY,
    ...(baseURL ? { baseURL } : {}),
    maxRetries: 0,
  });

  cachedClient = { apiKey: env.OPENAI_API_KEY, baseURL, client };

  return client;
}

/** Vrai si le fournisseur IA sélectionné est configuré. */
export function isAiConfigured(): boolean {
  const env = getServerEnv();

  if (env.AI_PROVIDER === "ollama") {
    return true;
  }

  return Boolean(env.OPENAI_API_KEY);
}

/** Modèle effectif du fournisseur sélectionné (utilisé aussi pour l'empreinte). */
export function getConfiguredAiModel(): string {
  const env = getServerEnv();

  return env.AI_PROVIDER === "ollama" ? env.OLLAMA_MODEL : env.OPENAI_MODEL;
}

export function createOpenAIAiClient(): AiClient | null {
  const client = getOpenAIClient();

  if (!client) {
    return null;
  }

  return {
    async generate(request) {
      const response = await client.responses.parse(
        {
          model: request.model,
          instructions: request.systemPrompt,
          input: request.userPrompt,
          max_output_tokens: request.maxOutputTokens,
          store: false,
          text: {
            format: zodTextFormat(request.schema, request.schemaName),
          },
        },
        { timeout: request.timeoutMs },
      );

      return {
        parsed: response.output_parsed ?? null,
        inputTokens: response.usage?.input_tokens ?? null,
        outputTokens: response.usage?.output_tokens ?? null,
        model: response.model ?? null,
        providerRequestId: response.id ?? null,
      };
    },
  };
}

export function createConfiguredAiClient(): AiClient | null {
  const env = getServerEnv();

  if (env.AI_PROVIDER === "ollama") {
    return createOllamaAiClient({
      baseUrl: env.OLLAMA_BASE_URL ?? DEFAULT_OLLAMA_BASE_URL,
    });
  }

  return createOpenAIAiClient();
}
