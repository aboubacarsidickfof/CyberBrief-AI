import type { ZodType } from "zod";

/** Requête minimale envoyée au fournisseur (OpenAI en production, mock en test). */
export type AiGenerationRequest = {
  model: string;
  systemPrompt: string;
  userPrompt: string;
  /** Schéma Zod (converti en JSON Schema strict par le client OpenAI). */
  schema: ZodType;
  /** Nom du format JSON Schema exposé au modèle. */
  schemaName: string;
  maxOutputTokens: number;
  timeoutMs: number;
};

export type AiGenerationResult = {
  /** Objet déjà analysé/parsé par le client, ou `null` si absent. */
  parsed: unknown;
  inputTokens: number | null;
  outputTokens: number | null;
  model: string | null;
  providerRequestId: string | null;
};

export type AiClient = {
  generate(request: AiGenerationRequest): Promise<AiGenerationResult>;
};
