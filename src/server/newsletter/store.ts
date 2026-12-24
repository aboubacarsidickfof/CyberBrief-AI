import "server-only";

import { getServerEnv } from "@/lib/env.server";
import { getDatabase } from "@/server/db";
import { attempt } from "@/server/db/attempt";
import { callFunction } from "@/server/db/call";
import type { NewsletterClaim } from "@/server/email/newsletter-message";
import type { EmailStore } from "@/server/email/run";

import { hashToken, type SubscriptionRepository } from "./subscription";

/** `service_role` : ces fonctions sont refusées à tous les comptes. */

export function createSubscriptionRepository(): SubscriptionRepository | null {
  const database = getDatabase();

  if (!database) {
    return null;
  }

  const { asService } = database;

  return {
    async request({ email, locale, tokenHash, visitorHash }) {
      const [row] = await asService((tx) =>
        callFunction(tx, "request_newsletter", {
          p_email: email,
          p_locale: locale,
          p_token_hash: tokenHash,
          p_visitor_hash: visitorHash,
        }),
      );

      return row!.result;
    },

    async release(tokenHash) {
      await attempt("[newsletter] request release", () =>
        asService((tx) =>
          callFunction(tx, "release_newsletter_request", { p_token_hash: tokenHash }),
        ),
      );
    },
  };
}

export async function confirmSubscription(
  token: string,
): Promise<"ok" | "unknown_token" | "unavailable"> {
  const database = getDatabase();

  if (!database) {
    return "unavailable";
  }

  const done = await attempt("[newsletter] confirmation", () =>
    database.asService((tx) =>
      callFunction(tx, "confirm_newsletter", { p_token_hash: hashToken(token) }),
    ),
  );

  if (!done.ok) {
    return "unavailable";
  }

  return done.value[0]?.result ? "ok" : "unknown_token";
}

export function createNewsletterStore(): EmailStore<NewsletterClaim> | null {
  const database = getDatabase();

  if (!database) {
    return null;
  }

  const { asService } = database;

  return {
    async claim() {
      const rows = await asService((tx) =>
        callFunction(tx, "claim_newsletter", {
          p_daily_limit: getServerEnv().NEWSLETTER_DAILY_LIMIT,
        }),
      );

      return rows.map((row) => ({
        emailId: row.delivery_id,
        email: row.email,
        locale: row.locale,
        unsubscribeToken: row.unsubscribe_token,
        articles: row.articles,
      }));
    },

    async finish(deliveryId, outcome) {
      // Issue non enregistrée : le passage suivant renverra la même clé, sans doublon.
      await attempt("[newsletter] outcome", () =>
        asService((tx) =>
          callFunction(tx, "finish_newsletter_delivery", {
            p_delivery_id: deliveryId,
            p_outcome: outcome === "gone" ? "rejected" : outcome,
          }),
        ),
      );
    },
  };
}
