import { z } from "zod";

import type { AiClient, AiGenerationRequest, AiGenerationResult } from "./types";

/**
 * Adaptateur Ollama local (API native `/api/chat`).
 *
 * - Aucune clé API, aucun coût : les données restent sur la machine locale.
 * - Le schéma Zod est converti en JSON Schema et transmis via `format`
 *   (sortie structurée Ollama), puis validé de nouveau par Zod dans
 *   l'orchestration (`analyze.ts`).
 * - `num_predict` borne le nombre de tokens générés.
 * - Ce module est volontairement sans `server-only` et accepte un `fetch`
 *   injecté pour être vérifié avec des mocks, sans réseau.
 */

export const DEFAULT_OLLAMA_BASE_URL = "http://127.0.0.1:11434";
export const DEFAULT_OLLAMA_MODEL = "qwen3:8b";

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export type OllamaChatRequest = {
  model: string;
  stream: false;
  format: Record<string, unknown>;
  messages: Array<{ role: "system" | "user"; content: string }>;
  options: {
    temperature: number;
    num_predict: number;
  };
};

/** Convertit un schéma Zod en JSON Schema accepté par Ollama (`format`). */
export function toOllamaJsonSchema(schema: AiGenerationRequest["schema"]): Record<string, unknown> {
  const jsonSchema = z.toJSONSchema(schema) as Record<string, unknown>;
  const result = { ...jsonSchema };
  delete result.$schema;

  return result;
}

export function buildOllamaChatRequest(request: AiGenerationRequest): OllamaChatRequest {
  return {
    model: request.model,
    stream: false,
    format: toOllamaJsonSchema(request.schema),
    messages: [
      { role: "system", content: request.systemPrompt },
      { role: "user", content: request.userPrompt },
    ],
    options: {
      temperature: 0,
      num_predict: request.maxOutputTokens,
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseModelJson(content: string): unknown {
  const trimmed = content.trim();
  const withoutFence = trimmed.startsWith("```")
    ? trimmed
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "")
        .trim()
    : trimmed;

  try {
    return JSON.parse(withoutFence) as unknown;
  } catch {
    return null;
  }
}

/** Normalise la réponse de `/api/chat` vers le contrat `AiGenerationResult`. */
export function parseOllamaChatResponse(
  payload: unknown,
  fallbackModel: string,
): AiGenerationResult {
  if (!isRecord(payload)) {
    throw new Error("Réponse Ollama invalide.");
  }

  if (typeof payload.error === "string" && payload.error.trim().length > 0) {
    throw new Error(`Ollama : ${payload.error.trim().slice(0, 300)}`);
  }

  const message = payload.message;

  if (!isRecord(message) || typeof message.content !== "string") {
    throw new Error("Réponse Ollama sans contenu.");
  }

  return {
    parsed: parseModelJson(message.content),
    inputTokens: typeof payload.prompt_eval_count === "number" ? payload.prompt_eval_count : null,
    outputTokens: typeof payload.eval_count === "number" ? payload.eval_count : null,
    model:
      typeof payload.model === "string" && payload.model.trim().length > 0
        ? payload.model
        : fallbackModel,
    providerRequestId: null,
  };
}

export type OllamaClientOptions = {
  baseUrl?: string;
  fetchImpl?: FetchLike;
};

export function createOllamaAiClient(options: OllamaClientOptions = {}): AiClient {
  const baseUrl = (options.baseUrl ?? DEFAULT_OLLAMA_BASE_URL).replace(/\/+$/, "");
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    async generate(request) {
      const response = await fetchImpl(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(buildOllamaChatRequest(request)),
        signal: AbortSignal.timeout(request.timeoutMs),
      });

      if (!response.ok) {
        const detail = await response
          .text()
          .catch(() => "")
          .then((text) => text.replace(/\s+/g, " ").trim().slice(0, 300));

        throw new Error(`Ollama HTTP ${response.status}${detail ? ` : ${detail}` : ""}`);
      }

      let payload: unknown;

      try {
        payload = await response.json();
      } catch {
        throw new Error("Réponse JSON Ollama invalide.");
      }

      return parseOllamaChatResponse(payload, request.model);
    },
  };
}
