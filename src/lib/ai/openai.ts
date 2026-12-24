import type OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";

import type { AiClient } from "./types";

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/**
 * Adaptateur OpenAI (Responses API).
 *
 * Ce module est volontairement sans `server-only` et reçoit le client SDK par
 * injection pour être vérifié avec un `fetch` simulé, sans réseau.
 *
 * `responses.create` est préféré à `responses.parse` : ce dernier lève une
 * exception sur une sortie non conforme et fait perdre les tokens facturés.
 * La validation Zod est faite par l'orchestration (`analyze.ts`).
 */
export function createOpenAIAdapter(client: OpenAI): AiClient {
  return {
    async generate(request) {
      const response = await client.responses.create(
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
        parsed: parseJson(response.output_text),
        inputTokens: response.usage?.input_tokens ?? null,
        outputTokens: response.usage?.output_tokens ?? null,
        model: response.model ?? null,
        providerRequestId: response.id ?? null,
      };
    },
  };
}
