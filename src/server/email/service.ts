import "server-only";

import { randomUUID } from "node:crypto";

import { getClientEnv } from "@/lib/env";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { handleAutomationLog } from "@/server/automation/service";

import { sendAlertEmails, type AlertEmailRun } from "./alert-emails";
import { buildAlertEmail } from "./message";
import { createEmailSender } from "./resend";
import { createAlertEmailStore } from "./store";

/** Un passage d'envoi. `null` : base ou service d'envoi non configuré. */
export async function runAlertEmails(): Promise<AlertEmailRun | null> {
  const store = createAlertEmailStore();
  const sender = createEmailSender();

  if (!store || !sender) {
    return null;
  }

  const dictionaries = { fr: getDictionary("fr"), en: getDictionary("en") };
  const appUrl = getClientEnv().NEXT_PUBLIC_APP_URL;
  const run = await sendAlertEmails({
    store,
    send: (claim) =>
      sender(buildAlertEmail(claim, dictionaries, appUrl), `alert-email-${claim.emailId}`),
  });

  await logRun(run);
  return run;
}

/** Visible dans Administration → Suivi ; un passage sans e-mail n'est pas noté. */
async function logRun({ sent, rejected, postponed, reason }: AlertEmailRun): Promise<void> {
  if (sent + rejected + postponed === 0) {
    return;
  }

  try {
    await handleAutomationLog({
      runId: `emails-${randomUUID()}`,
      workflowName: "cyberbrief-alert-emails",
      step: "send",
      status: rejected + postponed === 0 ? "success" : sent > 0 ? "partial" : "failed",
      message: `E-mails envoyés : ${sent}. Refusés : ${rejected}. Reportés : ${postponed}.`,
      ...(reason ? { errorDetails: { errors: [reason] } } : {}),
    });
  } catch {
    console.error("[email] run not logged");
  }
}
