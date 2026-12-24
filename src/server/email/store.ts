import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { EmailList } from "@/lib/validation/emails";

import type { AlertEmailClaim } from "./alert-message";
import type { EmailStore } from "./run";

/** `service_role` : ces fonctions sont refusées aux lecteurs. */
export function createAlertEmailStore(): EmailStore<AlertEmailClaim> | null {
  const trusted = createSupabaseAdminClient();

  if (!trusted) {
    return null;
  }

  return {
    async claim() {
      const { data, error } = await trusted.rpc("claim_alert_emails", {});

      if (error) {
        throw error;
      }

      return data.map((row) => ({
        emailId: row.email_id,
        email: row.email,
        locale: row.locale,
        unsubscribeToken: row.unsubscribe_token,
        total: Number(row.total),
        articles: row.articles,
      }));
    },

    async finish(emailId, outcome) {
      const { error } = await trusted.rpc("finish_alert_email", {
        p_email_id: emailId,
        p_outcome: outcome === "gone" ? "rejected" : outcome,
      });

      // Issue non enregistrée : le passage suivant renverra la même clé, sans doublon.
      if (error) {
        console.error("[email] outcome not saved", { code: error.code });
      }
    },
  };
}

export async function unsubscribe(
  token: string,
  list: EmailList,
): Promise<"ok" | "unknown_token" | "unavailable"> {
  const trusted = createSupabaseAdminClient();

  if (!trusted) {
    return "unavailable";
  }

  const { data, error } = await trusted.rpc(
    list === "newsletter" ? "unsubscribe_newsletter" : "unsubscribe_alert_emails",
    { p_token: token },
  );

  if (error) {
    console.error("[email] unsubscribe failed", { code: error.code });
    return "unavailable";
  }

  return data ? "ok" : "unknown_token";
}
