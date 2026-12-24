import "server-only";

import { sql } from "kysely";

import { getDatabase } from "@/server/db";

import type { BillingStore } from "./billing";

/** `service_role` : un lecteur ne peut écrire ni son abonnement ni son rôle. */
export function createBillingStore(): BillingStore | null {
  const database = getDatabase();

  if (!database) {
    return null;
  }

  const { asService } = database;

  async function getCustomerId(userId: string): Promise<string | null> {
    const row = await asService((tx) =>
      tx
        .selectFrom("subscriptions")
        .select("stripe_customer_id")
        .where("user_id", "=", userId)
        .executeTakeFirst(),
    );

    return row?.stripe_customer_id ?? null;
  }

  return {
    getCustomerId,

    async saveCustomerId(userId, customerId, previousId) {
      const row = await asService((tx) =>
        tx
          .updateTable("subscriptions")
          .set({ stripe_customer_id: customerId })
          .where("user_id", "=", userId)
          .where("stripe_customer_id", "is not distinct from", previousId)
          .returning("stripe_customer_id")
          .executeTakeFirst(),
      );
      const saved = row?.stripe_customer_id ?? (await getCustomerId(userId));

      if (!saved || saved === previousId) {
        throw new Error("customer not saved");
      }

      return saved;
    },

    async getRole(userId) {
      const row = await asService((tx) =>
        tx.selectFrom("user_roles").select("role").where("user_id", "=", userId).executeTakeFirst(),
      );

      return row?.role ?? null;
    },

    async findUserId(customerId) {
      const row = await asService((tx) =>
        tx
          .selectFrom("subscriptions")
          .select("user_id")
          .where("stripe_customer_id", "=", customerId)
          .executeTakeFirst(),
      );

      return row?.user_id ?? null;
    },

    async apply(userId, state, readAt) {
      const { rows } = await asService((tx) =>
        sql<{ applied: boolean }>`
          select public.apply_subscription(
            p_user_id => ${userId},
            p_plan => ${state.plan},
            p_status => ${state.status},
            p_read_at => ${readAt.toISOString()},
            p_subscription_id => ${state.subscriptionId},
            p_price_id => ${state.priceId},
            p_period_start => ${state.periodStart},
            p_period_end => ${state.periodEnd},
            p_cancel_at_period_end => ${state.cancelAtPeriodEnd}
          ) as applied`.execute(tx),
      );

      return rows[0]!.applied;
    },
  };
}
