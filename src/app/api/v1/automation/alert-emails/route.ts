import { connection } from "next/server";

import { readVerifiedAutomationWebhook } from "@/lib/api/automation-webhook";
import { apiJson, apiServiceUnavailable } from "@/lib/api/response";
import { runAlertEmails } from "@/server/email/service";

export const maxDuration = 60;

const MAX_BODY_BYTES = 1024;

/**
 * POST /api/v1/automation/alert-emails
 *
 * Envoie les e-mails d'alerte dus. Appelé par n8n toutes les 15 minutes, avec
 * la même authentification HMAC que les autres webhooks. Le corps est ignoré.
 */
export async function POST(request: Request) {
  await connection();

  const webhook = await readVerifiedAutomationWebhook(request, MAX_BODY_BYTES);

  if (!webhook.ok) {
    return webhook.response;
  }

  try {
    const run = await runAlertEmails();
    return run ? apiJson({ data: run }) : apiServiceUnavailable();
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
    console.error("[email] run failed", { code });
    return apiServiceUnavailable();
  }
}
