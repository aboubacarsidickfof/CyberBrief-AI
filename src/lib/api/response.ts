import { NextResponse } from "next/server";

/**
 * Réponses JSON de l'API `/api/v1`.
 *
 * Enveloppe d'erreur : `{ error: { code, message, details? } }` (voir API.md).
 * `Cache-Control: no-store` par défaut : les réponses peuvent dépendre de la
 * session (visibilité Premium selon le rôle) et ne doivent jamais être mises
 * en cache par un intermédiaire.
 */

export const API_CACHE_CONTROL = "no-store";

export function apiJson(body: unknown, status = 200, headers?: HeadersInit): NextResponse {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Cache-Control", API_CACHE_CONTROL);
  return NextResponse.json(body, { status, headers: responseHeaders });
}

export type ApiErrorDetail = { path: string; message: string };

export function apiError(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): NextResponse {
  return apiJson(
    {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    status,
  );
}

/** `400 validation_error` : paramètres de requête invalides (détail par champ). */
export function apiValidationError(details: ApiErrorDetail[]): NextResponse {
  return apiError(400, "validation_error", "Invalid request parameters.", details);
}

/** `401 unauthorized` : webhook sans signature valide ou horodatage hors tolérance. */
export function apiUnauthorized(message = "Invalid or missing webhook signature."): NextResponse {
  return apiError(401, "unauthorized", message);
}

/** `413 payload_too_large` : corps de requête au-delà de la limite autorisée. */
export function apiPayloadTooLarge(): NextResponse {
  return apiError(413, "payload_too_large", "Request body is too large.");
}

/** `404 not_found` : ressource absente ou non publiée. */
export function apiNotFound(message = "The requested resource was not found."): NextResponse {
  return apiError(404, "not_found", message);
}

/** `429 rate_limited` : trop de requêtes ; `Retry-After` donne l'attente en secondes. */
export function apiRateLimited(retryAfterSeconds: number): NextResponse {
  return apiJson(
    { error: { code: "rate_limited", message: "Too many requests. Please retry later." } },
    429,
    { "Retry-After": String(retryAfterSeconds) },
  );
}

/** `503 service_unavailable` : configuration ou base indisponible (détail non divulgué). */
export function apiServiceUnavailable(): NextResponse {
  return apiError(503, "service_unavailable", "The content service is temporarily unavailable.");
}
