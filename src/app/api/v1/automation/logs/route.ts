import { connection } from "next/server";

import { readVerifiedAutomationWebhook } from "@/lib/api/automation-webhook";
import { apiJson, apiServiceUnavailable, apiValidationError } from "@/lib/api/response";
import { LOG_MAX_BODY_BYTES } from "@/lib/automation/schemas";
import { handleAutomationLog } from "@/server/automation/service";

/**
 * POST /api/v1/automation/logs
 *
 * Enregistre une étape ou une erreur d'exécution du workflow n8n dans
 * `automation_logs` (écriture `service_role` uniquement). Même
 * authentification HMAC que `/api/v1/automation/ingest`.
 */
export async function POST(request: Request) {
  await connection();

  const webhook = await readVerifiedAutomationWebhook(request, LOG_MAX_BODY_BYTES);

  if (!webhook.ok) {
    return webhook.response;
  }

  try {
    const result = await handleAutomationLog(webhook.json);

    switch (result.status) {
      case "invalid_payload":
        return apiValidationError(result.issues);
      case "recorded":
        return apiJson({ data: { id: result.id } }, 201);
      case "unavailable":
        return apiServiceUnavailable();
    }
  } catch {
    return apiServiceUnavailable();
  }
}
