import "server-only";

import { cacheLife, io } from "next/cache";

import type { SubscriptionRow } from "@/types/database";
import { pickPrices, type ProPrice } from "@/server/billing/billing";
import { getBillingConfig, getStripe } from "@/server/billing/stripe";
import { attempt } from "@/server/db/attempt";
import { getReader } from "@/server/db/reader";

export type ProOffer =
  { status: "ok"; prices: ProPrice[] } | { status: "closed" } | { status: "error" };

async function readPrices(productId: string): Promise<ProPrice[]> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });

  const stripe = getStripe();

  if (!stripe) {
    return [];
  }

  const { data } = await stripe.prices.list({
    product: productId,
    active: true,
    type: "recurring",
    limit: 100,
  });

  return pickPrices(data);
}

/** Prix du produit Pro dans Stripe, relus toutes les cinq minutes au plus. */
export async function getProOffer(): Promise<ProOffer> {
  // Jamais pendant la construction du site : Stripe peut être injoignable.
  await io();

  const config = getBillingConfig();

  if (!config) {
    return { status: "closed" };
  }

  try {
    const prices = await readPrices(config.productId);
    return prices.length > 0 ? { status: "ok", prices } : { status: "closed" };
  } catch (error) {
    console.error("[billing] prices failed", { code: (error as { code?: string }).code });
    return { status: "error" };
  }
}

export type AccountSubscription = Pick<
  SubscriptionRow,
  "plan" | "status" | "current_period_end" | "cancel_at_period_end" | "stripe_customer_id"
>;

export async function getAccountSubscription(userId: string): Promise<AccountSubscription | null> {
  const reader = await getReader();

  if (!reader) {
    return null;
  }

  const read = await attempt("[billing] subscription query", () =>
    reader((tx) =>
      tx
        .selectFrom("subscriptions")
        .select([
          "plan",
          "status",
          "current_period_end",
          "cancel_at_period_end",
          "stripe_customer_id",
        ])
        .where("user_id", "=", userId)
        .executeTakeFirst(),
    ),
  );

  return (read.ok && read.value) || null;
}
