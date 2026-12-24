import "server-only";

import type { EmailList } from "@/lib/validation/emails";
import { getDatabase } from "@/server/db";
import { attempt } from "@/server/db/attempt";
import { callFunction } from "@/server/db/call";

import type { AlertEmailClaim } from "./alert-message";
import type { EmailStore } from "./run";

/** `service_role` : ces fonctions sont refusées aux lecteurs. */
export function createAlertEmailStore(): EmailStore<AlertEmailClaim> | null {
  const database = getDatabase();

  if (!database) {
    return null;
  }

  const { asService } = database;

  return {
    async claim() {
      const rows = await asService((tx) => callFunction(tx, "claim_alert_emails", {}));

      return rows.map((row) => ({
        emailId: row.email_id,
        email: row.email,
        locale: row.locale,
        unsubscribeToken: row.unsubscribe_token,
        total: row.total,
        articles: row.articles,
      }));
    },

    async finish(emailId, outcome) {
      // Issue non enregistrée : le passage suivant renverra la même clé, sans doublon.
      await attempt("[email] outcome", () =>
        asService((tx) =>
          callFunction(tx, "finish_alert_email", {
            p_email_id: emailId,
            p_outcome: outcome === "gone" ? "rejected" : outcome,
          }),
        ),
      );
    },
  };
}

export async function unsubscribe(
  token: string,
  list: EmailList,
): Promise<"ok" | "unknown_token" | "unavailable"> {
  const database = getDatabase();

  if (!database) {
    return "unavailable";
  }

  const done = await attempt("[email] unsubscribe", () =>
    database.asService((tx) =>
      callFunction(
        tx,
        list === "newsletter" ? "unsubscribe_newsletter" : "unsubscribe_alert_emails",
        { p_token: token },
      ),
    ),
  );

  if (!done.ok) {
    return "unavailable";
  }

  return done.value[0]?.result ? "ok" : "unknown_token";
}
