import "server-only";

import { cacheLife, io } from "next/cache";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { SubscriptionRow } from "@/types/database";
import { pickPrices, type ProPrice } from "@/server/billing/billing";
import { getBillingConfig, getStripe } from "@/server/billing/stripe";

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
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase
    .from("subscriptions")
    .select("plan, status, current_period_end, cancel_at_period_end, stripe_customer_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error("[billing] subscription query failed", { code: error.code });
    return null;
  }

  return data;
}
