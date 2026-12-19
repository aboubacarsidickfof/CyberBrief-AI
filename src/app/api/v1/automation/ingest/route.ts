import { connection } from "next/server";

import { readVerifiedAutomationWebhook } from "@/lib/api/automation-webhook";
import { apiJson, apiServiceUnavailable, apiValidationError } from "@/lib/api/response";
import { INGEST_MAX_BODY_BYTES } from "@/lib/automation/schemas";
import { handleAutomationIngest } from "@/server/automation/service";

/**
 * POST /api/v1/automation/ingest
 *
 * Réception d'un élément normalisé par n8n (Gmail, RSS, API éditeur, CVE).
 * Authentification HMAC obligatoire (`X-CyberBrief-Timestamp` +
 * `X-CyberBrief-Signature`), validation Zod, vérification anti-SSRF, puis
 * ingestion idempotente (`ingest_items.url_hash`) et analyse IA. L'article
 * éventuellement créé reste en `pending_review` : aucune publication
 * automatique.
 */
export const maxDuration = 60;

export async function POST(request: Request) {
  await connection();

  const webhook = await readVerifiedAutomationWebhook(request, INGEST_MAX_BODY_BYTES);

  if (!webhook.ok) {
    return webhook.response;
  }

  try {
    const result = await handleAutomationIngest(webhook.json);

    switch (result.status) {
      case "invalid_payload":
        return apiValidationError(result.issues);
      case "source_unavailable":
        return apiValidationError([{ path: "sourceSlug", message: result.message }]);
      case "url_rejected":
        return apiValidationError([{ path: "url", message: result.message }]);
      case "processed":
      case "duplicate":
      case "failed":
        return apiJson({ data: result });
      case "unavailable":
        return apiServiceUnavailable();
    }
  } catch {
    return apiServiceUnavailable();
  }
}
