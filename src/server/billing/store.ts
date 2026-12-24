import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";

import type { BillingStore } from "./billing";

/** `service_role` : un lecteur ne peut écrire ni son abonnement ni son rôle. */
export function createBillingStore(): BillingStore | null {
  const trusted = createSupabaseAdminClient();

  if (!trusted) {
    return null;
  }

  async function getCustomerId(userId: string): Promise<string | null> {
    const { data, error } = await trusted!
      .from("subscriptions")
      .select("stripe_customer_id")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      throw error;
    }

    return data?.stripe_customer_id ?? null;
  }

  return {
    getCustomerId,

    async saveCustomerId(userId, customerId, previousId) {
      const update = trusted
        .from("subscriptions")
        .update({ stripe_customer_id: customerId })
        .eq("user_id", userId);
      const { data, error } = await (
        previousId
          ? update.eq("stripe_customer_id", previousId)
          : update.is("stripe_customer_id", null)
      )
        .select("stripe_customer_id")
        .maybeSingle();

      if (error) {
        throw error;
      }

      const saved = data?.stripe_customer_id ?? (await getCustomerId(userId));

      if (!saved || saved === previousId) {
        throw new Error("customer not saved");
      }

      return saved;
    },

    async getRole(userId) {
      const { data, error } = await trusted
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .maybeSingle();

      if (error) {
        throw error;
      }

      return data?.role ?? null;
    },

    async findUserId(customerId) {
      const { data, error } = await trusted
        .from("subscriptions")
        .select("user_id")
        .eq("stripe_customer_id", customerId)
        .maybeSingle();

      if (error) {
        throw error;
      }

      return data?.user_id ?? null;
    },

    async apply(userId, state, readAt) {
      const { data, error } = await trusted.rpc("apply_subscription", {
        p_user_id: userId,
        p_plan: state.plan,
        p_status: state.status,
        p_read_at: readAt.toISOString(),
        p_subscription_id: state.subscriptionId,
        p_price_id: state.priceId,
        p_period_start: state.periodStart,
        p_period_end: state.periodEnd,
        p_cancel_at_period_end: state.cancelAtPeriodEnd,
      });

      if (error) {
        throw error;
      }

      return data;
    },
  };
}
