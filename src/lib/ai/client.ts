import "server-only";

import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";

import { getServerEnv } from "@/lib/env.server";

import type { AiClient } from "./types";

/**
 * Client OpenAI côté serveur uniquement.
 *
 * - `server-only` empêche tout import depuis un composant client.
 * - `maxRetries: 0` : les tentatives sont pilotées et journalisées par notre
 *   orchestration (bornées par `OPENAI_MAX_ATTEMPTS`).
 * - `store: false` : aucune conservation côté OpenAI au-delà de la réponse.
 * - Aucun appel n'est effectué sans `OPENAI_API_KEY`.
 */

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

/** Vrai si la couche IA est configurée (clé API présente). */
export function isAiConfigured(): boolean {
  return Boolean(getServerEnv().OPENAI_API_KEY);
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
