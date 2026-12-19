import "server-only";

import type { NextResponse } from "next/server";

import { verifyAutomationRequest } from "@/lib/automation/hmac";
import { readLimitedBody } from "@/lib/automation/webhook";
import { getServerEnv } from "@/lib/env.server";

import {
  apiPayloadTooLarge,
  apiServiceUnavailable,
  apiUnauthorized,
  apiValidationError,
} from "./response";

/**
 * Contrôle commun des webhooks n8n : configuration du secret, lecture bornée
 * du corps brut, vérification HMAC + horodatage avant tout parsing JSON.
 * Retourne une réponse d'erreur prête à renvoyer ou le JSON validé.
 */
export type VerifiedAutomationWebhook =
  { ok: true; rawBody: string; json: unknown } | { ok: false; response: NextResponse };

export async function readVerifiedAutomationWebhook(
  request: Request,
  maxBytes: number,
): Promise<VerifiedAutomationWebhook> {
  let secret: string | undefined;

  try {
    secret = getServerEnv().AUTOMATION_WEBHOOK_SECRET;
  } catch {
    return { ok: false, response: apiServiceUnavailable() };
  }

  if (!secret) {
    return { ok: false, response: apiServiceUnavailable() };
  }

  const body = await readLimitedBody(request, maxBytes);

  if (!body.ok) {
    if (body.reason === "too_large") {
      return { ok: false, response: apiPayloadTooLarge() };
    }

    return {
      ok: false,
      response: apiValidationError([{ path: "body", message: "Corps de requête illisible." }]),
    };
  }

  const verification = verifyAutomationRequest({
    headers: request.headers,
    rawBody: body.body,
    secret,
  });

  if (!verification.ok) {
    return { ok: false, response: apiUnauthorized() };
  }

  let json: unknown;

  try {
    json = JSON.parse(body.body);
  } catch {
    return {
      ok: false,
      response: apiValidationError([{ path: "body", message: "JSON invalide." }]),
    };
  }

  return { ok: true, rawBody: body.body, json };
}
