import "server-only";

import Stripe from "stripe";

import { accountPath } from "@/lib/auth/paths";
import { pricingPath } from "@/lib/content/paths";
import { getClientEnv } from "@/lib/env";
import { getServerEnv } from "@/lib/env.server";
import type { Locale } from "@/lib/i18n/config";

import type { SubscriptionStatus } from "@/types/database";

import type { BillingGateway } from "./billing";

const KNOWN_STATUSES: readonly string[] = [
  "active",
  "trialing",
  "past_due",
  "canceled",
  "incomplete",
  "incomplete_expired",
  "unpaid",
  "paused",
] satisfies SubscriptionStatus[];

let client: Stripe | undefined;

export function getStripe(): Stripe | null {
  const key = getServerEnv().STRIPE_SECRET_KEY;

  if (!key) {
    return null;
  }

  client ??= new Stripe(key, { timeout: 15_000, maxNetworkRetries: 1 });
  return client;
}

/**
 * Configuration complète, ou `null` tant que l'abonnement n'est pas ouvert. Le
 * secret du webhook compte aussi : sans lui, un paiement n'ouvrirait aucun accès.
 */
export function getBillingConfig(): {
  stripe: Stripe;
  productId: string;
  webhookSecret: string;
} | null {
  const stripe = getStripe();
  const { STRIPE_PRO_PRODUCT_ID: productId, STRIPE_WEBHOOK_SECRET: webhookSecret } = getServerEnv();

  return stripe && productId && webhookSecret ? { stripe, productId, webhookSecret } : null;
}

export function createBillingGateway(stripe: Stripe): BillingGateway {
  const absolute = (path: string) => `${getClientEnv().NEXT_PUBLIC_APP_URL}${path}`;
  const settingsUrl = (locale: Locale) => absolute(accountPath(locale, "settings"));

  return {
    async customerExists(customerId) {
      try {
        return !(await stripe.customers.retrieve(customerId)).deleted;
      } catch (error) {
        if (error instanceof Stripe.errors.StripeError && error.code === "resource_missing") {
          return false;
        }

        throw error;
      }
    },

    async createCustomer(user, previousId) {
      const customer = await stripe.customers.create(
        { email: user.email, metadata: { user_id: user.id } },
        // Un double clic ne crée pas deux fiches.
        { idempotencyKey: `customer-${user.id}-${previousId ?? "new"}` },
      );

      return customer.id;
    },

    async listSubscriptions(customerId) {
      const { data } = await stripe.subscriptions.list({
        customer: customerId,
        status: "all",
        limit: 100,
      });

      return data.map((entry) => {
        const item = entry.items.data[0];
        const product = item?.price.product;

        return {
          id: entry.id,
          // Un statut encore inconnu n'ouvre rien, mais reste à annuler ou à gérer.
          status: KNOWN_STATUSES.includes(entry.status)
            ? (entry.status as SubscriptionStatus)
            : "paused",
          created: entry.created,
          productId: (typeof product === "string" ? product : product?.id) ?? null,
          priceId: item?.price.id ?? null,
          periodStart: item?.current_period_start ?? null,
          periodEnd: item?.current_period_end ?? null,
          cancelAt: entry.cancel_at,
          cancelAtPeriodEnd: entry.cancel_at_period_end,
        };
      });
    },

    async expireOpenCheckouts(customerId) {
      const { data } = await stripe.checkout.sessions.list({
        customer: customerId,
        status: "open",
        limit: 100,
      });

      for (const session of data) {
        await stripe.checkout.sessions.expire(session.id);
      }
    },

    async createCheckout({ customerId, priceId, locale }) {
      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        customer: customerId,
        line_items: [{ price: priceId, quantity: 1 }],
        locale,
        success_url: `${settingsUrl(locale)}?abonnement=merci`,
        cancel_url: absolute(pricingPath(locale)),
      });

      if (!session.url) {
        throw new Error("checkout url missing");
      }

      return session.url;
    },

    async createPortal(customerId, locale) {
      const session = await stripe.billingPortal.sessions.create({
        customer: customerId,
        locale,
        return_url: settingsUrl(locale),
      });

      return session.url;
    },

    async cancelSubscription(subscriptionId) {
      await stripe.subscriptions.cancel(subscriptionId);
    },
  };
}
