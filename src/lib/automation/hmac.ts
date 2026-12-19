import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Authentification des webhooks d'automatisation (n8n → CyberBrief AI).
 *
 * En-têtes attendus :
 * - `X-CyberBrief-Timestamp` : horodatage Unix en secondes ;
 * - `X-CyberBrief-Signature` : HMAC SHA-256 hexadécimal de
 *   `${timestamp}.${corps brut}`, éventuellement préfixé `sha256=`.
 *
 * La tolérance anti-rejeu est de 5 minutes (passé et futur). La comparaison
 * utilise `timingSafeEqual` pour ne pas fuiter d'information par le temps.
 */

export const AUTOMATION_TIMESTAMP_HEADER = "x-cyberbrief-timestamp";
export const AUTOMATION_SIGNATURE_HEADER = "x-cyberbrief-signature";
export const AUTOMATION_TIMESTAMP_TOLERANCE_SECONDS = 300;

export type AutomationSignatureFailure =
  | "missing_timestamp"
  | "invalid_timestamp"
  | "stale_timestamp"
  | "missing_signature"
  | "invalid_signature";

export type AutomationSignatureResult =
  { ok: true; timestamp: number } | { ok: false; reason: AutomationSignatureFailure };

/** Calcule la signature hexadécimale d'un webhook (utilisée aussi pour les tests). */
export function createAutomationSignature(
  secret: string,
  timestamp: string,
  rawBody: string,
): string {
  return createHmac("sha256", secret).update(`${timestamp}.${rawBody}`, "utf8").digest("hex");
}

export function verifyAutomationSignature(input: {
  secret: string;
  timestamp: string | null | undefined;
  signature: string | null | undefined;
  rawBody: string;
  nowSeconds?: number;
  toleranceSeconds?: number;
}): AutomationSignatureResult {
  if (typeof input.secret !== "string" || input.secret.length === 0) {
    return { ok: false, reason: "invalid_signature" };
  }

  const timestamp = typeof input.timestamp === "string" ? input.timestamp.trim() : "";

  if (!timestamp) {
    return { ok: false, reason: "missing_timestamp" };
  }

  // Horodatage Unix en secondes (chiffres uniquement, borné pour éviter les abus).
  if (!/^\d{1,12}$/.test(timestamp)) {
    return { ok: false, reason: "invalid_timestamp" };
  }

  const parsedTimestamp = Number.parseInt(timestamp, 10);

  if (!Number.isSafeInteger(parsedTimestamp)) {
    return { ok: false, reason: "invalid_timestamp" };
  }

  const nowSeconds = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  const toleranceSeconds = input.toleranceSeconds ?? AUTOMATION_TIMESTAMP_TOLERANCE_SECONDS;

  if (Math.abs(nowSeconds - parsedTimestamp) > toleranceSeconds) {
    return { ok: false, reason: "stale_timestamp" };
  }

  const rawSignature = typeof input.signature === "string" ? input.signature.trim() : "";

  if (!rawSignature) {
    return { ok: false, reason: "missing_signature" };
  }

  const normalized = rawSignature.toLowerCase();
  const hex = normalized.startsWith("sha256=") ? normalized.slice("sha256=".length) : normalized;

  if (!/^[0-9a-f]{64}$/.test(hex)) {
    return { ok: false, reason: "invalid_signature" };
  }

  const expectedHex = createAutomationSignature(input.secret, timestamp, input.rawBody);
  const expectedBuffer = Buffer.from(expectedHex, "hex");
  const providedBuffer = Buffer.from(hex, "hex");

  if (
    expectedBuffer.length !== providedBuffer.length ||
    !timingSafeEqual(expectedBuffer, providedBuffer)
  ) {
    return { ok: false, reason: "invalid_signature" };
  }

  return { ok: true, timestamp: parsedTimestamp };
}

/** Extrait les en-têtes puis vérifie la signature du corps brut. */
export function verifyAutomationRequest(input: {
  headers: Headers;
  rawBody: string;
  secret: string;
  nowSeconds?: number;
  toleranceSeconds?: number;
}): AutomationSignatureResult {
  return verifyAutomationSignature({
    secret: input.secret,
    timestamp: input.headers.get(AUTOMATION_TIMESTAMP_HEADER),
    signature: input.headers.get(AUTOMATION_SIGNATURE_HEADER),
    rawBody: input.rawBody,
    ...(input.nowSeconds !== undefined ? { nowSeconds: input.nowSeconds } : {}),
    ...(input.toleranceSeconds !== undefined ? { toleranceSeconds: input.toleranceSeconds } : {}),
  });
}
