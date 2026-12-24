import "server-only";

import { getServerEnv } from "@/lib/env.server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { NewsletterClaim } from "@/server/email/newsletter-message";
import type { EmailStore } from "@/server/email/run";

import { hashToken, type SubscriptionRepository } from "./subscription";

/** `service_role` : ces fonctions sont refusées à tous les comptes. */

export function createSubscriptionRepository(): SubscriptionRepository | null {
  const trusted = createSupabaseAdminClient();

  if (!trusted) {
    return null;
  }

  return {
    async request({ email, locale, tokenHash, visitorHash }) {
      const { data, error } = await trusted.rpc("request_newsletter", {
        p_email: email,
        p_locale: locale,
        p_token_hash: tokenHash,
        p_visitor_hash: visitorHash,
      });

      if (error) {
        throw error;
      }

      return data;
    },

    async release(tokenHash) {
      const { error } = await trusted.rpc("release_newsletter_request", {
        p_token_hash: tokenHash,
      });

      if (error) {
        console.error("[newsletter] request not released", { code: error.code });
      }
    },
  };
}

export async function confirmSubscription(
  token: string,
): Promise<"ok" | "unknown_token" | "unavailable"> {
  const trusted = createSupabaseAdminClient();

  if (!trusted) {
    return "unavailable";
  }

  const { data, error } = await trusted.rpc("confirm_newsletter", {
    p_token_hash: hashToken(token),
  });

  if (error) {
    console.error("[newsletter] confirmation failed", { code: error.code });
    return "unavailable";
  }

  return data ? "ok" : "unknown_token";
}

export function createNewsletterStore(): EmailStore<NewsletterClaim> | null {
  const trusted = createSupabaseAdminClient();

  if (!trusted) {
    return null;
  }

  return {
    async claim() {
      const { data, error } = await trusted.rpc("claim_newsletter", {
        p_daily_limit: getServerEnv().NEWSLETTER_DAILY_LIMIT,
      });

      if (error) {
        throw error;
      }

      return data.map((row) => ({
        emailId: row.delivery_id,
        email: row.email,
        locale: row.locale,
        unsubscribeToken: row.unsubscribe_token,
        articles: row.articles,
      }));
    },

    async finish(deliveryId, outcome) {
      const { error } = await trusted.rpc("finish_newsletter_delivery", {
        p_delivery_id: deliveryId,
        p_outcome: outcome === "gone" ? "rejected" : outcome,
      });

      // Issue non enregistrée : le passage suivant renverra la même clé, sans doublon.
      if (error) {
        console.error("[newsletter] outcome not saved", { code: error.code });
      }
    },
  };
}
