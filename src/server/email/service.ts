import "server-only";

import { randomUUID } from "node:crypto";

import { getClientEnv } from "@/lib/env";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { handleAutomationLog } from "@/server/automation/service";
import { createNewsletterStore } from "@/server/newsletter/store";

import { buildAlertEmail } from "./alert-message";
import { buildNewsletterEmail } from "./newsletter-message";
import { createEmailSender } from "./resend";
import { runInOrder, sendEmails, type EmailRun } from "./run";
import { createAlertEmailStore } from "./store";

/** n8n attend 90 secondes et l'hébergeur 60. */
const MAX_RUN_MS = 40_000;

/** Un passage d'envoi. `null` : base ou service d'envoi non configuré. */
export async function runEmails(): Promise<{
  alerts: EmailRun;
  newsletter: EmailRun | null;
} | null> {
  const alertStore = createAlertEmailStore();
  const newsletterStore = createNewsletterStore();
  const sender = createEmailSender();

  if (!alertStore || !newsletterStore || !sender) {
    return null;
  }

  const deadline = Date.now() + MAX_RUN_MS;
  const dictionaries = { fr: getDictionary("fr"), en: getDictionary("en") };
  const appUrl = getClientEnv().NEXT_PUBLIC_APP_URL;

  return runInOrder(
    () =>
      logged(
        "cyberbrief-alert-emails",
        sendEmails({
          store: alertStore,
          deadline,
          send: (claim) =>
            sender(buildAlertEmail(claim, dictionaries, appUrl), `alert-email-${claim.emailId}`),
        }),
      ),
    () =>
      logged(
        "cyberbrief-newsletter",
        sendEmails({
          store: newsletterStore,
          deadline,
          send: (claim) =>
            sender(
              buildNewsletterEmail(claim, dictionaries, appUrl),
              `newsletter-${claim.emailId}`,
            ),
        }),
      ),
  );
}

/** Visible dans Administration → Suivi ; un passage sans e-mail n'est pas noté. */
async function logged(workflowName: string, pending: Promise<EmailRun>): Promise<EmailRun> {
  const run = await pending;
  const { sent, rejected, postponed, reason } = run;

  if (sent + rejected + postponed === 0) {
    return run;
  }

  try {
    await handleAutomationLog({
      runId: `emails-${randomUUID()}`,
      workflowName,
      step: "send",
      status: rejected + postponed === 0 ? "success" : sent > 0 ? "partial" : "failed",
      message: `E-mails envoyés : ${sent}. Refusés : ${rejected}. Reportés : ${postponed}.`,
      ...(reason ? { errorDetails: { errors: [reason] } } : {}),
    });
  } catch {
    console.error("[email] run not logged");
  }

  return run;
}
