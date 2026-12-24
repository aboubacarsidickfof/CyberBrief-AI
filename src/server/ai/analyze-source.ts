import "server-only";

import { PROMPT_VERSION } from "@/lib/ai/prompts";
import type { AnalyzeSourceInput } from "@/lib/ai/schemas";

import { analyzeSource as runAnalysis, type AnalyzeSourceResult } from "./analyze";
import { createAiAnalysisRepository } from "./repository";
import { getAiRuntime } from "./runtime";

/**
 * Point d'entrée serveur de la couche IA.
 *
 * Câble le client du fournisseur sélectionné (`OPENAI_API_KEY` ou Ollama
 * local) et le dépôt `service_role` sur le cœur testable
 * `analyzeSource()`. Sera appelé par le webhook d'ingestion (Phase 6) et/ou
 * une action d'administration (Phase 7).
 *
 * Sans configuration fournisseur valide (clé OpenAI absente en mode `openai`)
 * ou sans base de données, aucun appel n'est effectué : le résultat est
 * `unavailable` (raison `configuration`).
 */
export async function analyzeSource(input: AnalyzeSourceInput): Promise<AnalyzeSourceResult> {
  const runtime = getAiRuntime(PROMPT_VERSION);

  if (!runtime) {
    return { status: "unavailable", reason: "configuration" };
  }

  const repository = createAiAnalysisRepository();

  if (!repository) {
    return { status: "unavailable", reason: "repository_unavailable" };
  }

  return runAnalysis(input, { ...runtime, repository });
}

export type { AnalyzeSourceResult };
export type { AnalyzeSourceInput };
