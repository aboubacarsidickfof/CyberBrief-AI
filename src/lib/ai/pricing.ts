/**
 * Estimation locale du coût d'un appel (USD).
 *
 * Les tarifs sont fournis par la configuration (`OPENAI_*_PRICE_PER_MTOK`) :
 * ils restent indicatifs et doivent être alignés sur la grille réelle du
 * modèle. Le montant est enregistré dans `ai_analyses.estimated_cost_usd`
 * (numeric(10,6)) et sert au plafond mensuel.
 */

export type TokenUsage = {
  inputTokens: number | null;
  outputTokens: number | null;
};

export type TokenRates = {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
};

export function estimateCostUsd(usage: TokenUsage, rates: TokenRates): number | null {
  const input = usage.inputTokens;
  const output = usage.outputTokens;

  if (input === null && output === null) {
    return null;
  }

  const safeInput = typeof input === "number" && Number.isFinite(input) && input >= 0 ? input : 0;
  const safeOutput =
    typeof output === "number" && Number.isFinite(output) && output >= 0 ? output : 0;

  const cost =
    (safeInput / 1_000_000) * rates.inputPerMillionUsd +
    (safeOutput / 1_000_000) * rates.outputPerMillionUsd;

  if (!Number.isFinite(cost) || cost < 0) {
    return null;
  }

  return Math.round(cost * 1_000_000) / 1_000_000;
}
