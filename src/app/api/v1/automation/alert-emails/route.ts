import { connection } from "next/server";

import { readVerifiedAutomationWebhook } from "@/lib/api/automation-webhook";
import { apiJson, apiServiceUnavailable } from "@/lib/api/response";
import { runEmails } from "@/server/email/service";
import { runPush } from "@/server/push/service";

export const maxDuration = 60;

const MAX_BODY_BYTES = 1024;
/** n8n attend 90 secondes et l'hébergeur 60. */
const MAX_RUN_MS = 40_000;
const MAX_PUSH_MS = 15_000;

/**
 * POST /api/v1/automation/alert-emails
 *
 * Envoie ce qui est dû : notifications sur les appareils, e-mails d'alerte, puis
 * newsletter du jeudi. Appelé par n8n toutes les 15 minutes, avec la même
 * authentification HMAC que les autres webhooks. Le corps est ignoré.
 */
export async function POST(request: Request) {
  await connection();

  const webhook = await readVerifiedAutomationWebhook(request, MAX_BODY_BYTES);

  if (!webhook.ok) {
    return webhook.response;
  }

  try {
    const start = Date.now();
    const push = await runPush(start + MAX_PUSH_MS);
    const emails = await runEmails(start + MAX_RUN_MS);

    return push || emails
      ? apiJson({ data: { push, alerts: null, newsletter: null, ...emails } })
      : apiServiceUnavailable();
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
    console.error("[automation] sending failed", { code });
    return apiServiceUnavailable();
  }
}
