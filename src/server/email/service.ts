import "server-only";

import { getClientEnv } from "@/lib/env";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { createNewsletterStore } from "@/server/newsletter/store";

import { buildAlertEmail } from "./alert-message";
import { buildNewsletterEmail } from "./newsletter-message";
import { createEmailSender } from "./resend";
import { runInOrder, sendEmails, type EmailRun } from "./run";
import { withRunLog } from "./run-log";
import { createAlertEmailStore } from "./store";

/** Un passage d'envoi. `null` : base ou service d'envoi non configuré. */
export async function runEmails(deadline: number): Promise<{
  alerts: EmailRun;
  newsletter: EmailRun | null;
} | null> {
  const alertStore = createAlertEmailStore();
  const newsletterStore = createNewsletterStore();
  const sender = createEmailSender();

  if (!alertStore || !newsletterStore || !sender) {
    return null;
  }

  const dictionaries = { fr: getDictionary("fr"), en: getDictionary("en") };
  const appUrl = getClientEnv().NEXT_PUBLIC_APP_URL;

  return runInOrder(
    () =>
      withRunLog(
        "cyberbrief-alert-emails",
        "E-mails envoyés",
        sendEmails({
          store: alertStore,
          deadline,
          send: (claim) =>
            sender(buildAlertEmail(claim, dictionaries, appUrl), `alert-email-${claim.emailId}`),
        }),
      ),
    () =>
      withRunLog(
        "cyberbrief-newsletter",
        "E-mails envoyés",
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
