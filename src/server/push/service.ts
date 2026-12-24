import "server-only";

import { getDictionary } from "@/lib/i18n/dictionaries";
import { withRunLog } from "@/server/email/run-log";
import { sendEmails, type EmailRun } from "@/server/email/run";

import { buildPushPayload } from "./message";
import { createPushSender } from "./sender";
import { createPushStore } from "./store";

/** Envoie les notifications dues. `null` : base ou clés non configurées. */
export async function runPush(deadline: number): Promise<EmailRun | null> {
  const store = createPushStore();
  const sender = createPushSender();

  if (!store || !sender) {
    return null;
  }

  const dictionaries = { fr: getDictionary("fr"), en: getDictionary("en") };

  return withRunLog(
    "cyberbrief-push",
    "Notifications envoyées",
    sendEmails({
      store,
      deadline,
      send: (claim) => sender(claim, buildPushPayload(claim, dictionaries)),
      // Chaque appareil dépend de son propre service : une panne n'arrête pas les autres.
      maxUnknown: Infinity,
    }),
  );
}
