import "server-only";

import type { ProfilePatch } from "@/lib/validation/account";
import { cancelBeforeDeletion } from "@/server/billing/billing";
import { createBillingStore } from "@/server/billing/store";
import { createBillingGateway, getStripe } from "@/server/billing/stripe";
import { getAccounts } from "@/server/auth";
import { getDatabase } from "@/server/db";
import { attempt } from "@/server/db/attempt";
import { getReader } from "@/server/db/reader";
import { limitLogin } from "@/server/security/limits";

import type { AccountRepository, DeletionRepository } from "./settings";

/** Réglages du lecteur : tout passe par sa session, donc par la RLS. */
export async function createAccountRepository(): Promise<
  | (AccountRepository & {
      updateProfile: (userId: string, patch: ProfilePatch) => Promise<boolean>;
    })
  | null
> {
  const reader = await getReader();

  if (!reader) {
    return null;
  }

  return {
    async updateProfile(userId, patch) {
      const saved = await attempt("[account] profile update", () =>
        reader((tx) =>
          tx
            .updateTable("profiles")
            .set(patch)
            .where("id", "=", userId)
            .returning("id")
            .executeTakeFirst(),
        ),
      );

      return saved.ok && saved.value !== undefined;
    },

    async listActiveCategoryIds() {
      const read = await attempt("[account] category list", () =>
        reader((tx) =>
          tx.selectFrom("categories").select("id").where("is_active", "=", true).execute(),
        ),
      );

      return read.ok ? read.value.map((row) => row.id) : null;
    },

    async listFollowedCategoryIds(userId) {
      const read = await attempt("[account] followed list", () =>
        reader((tx) =>
          tx
            .selectFrom("user_favorite_categories")
            .select("category_id")
            .where("user_id", "=", userId)
            .execute(),
        ),
      );

      return read.ok ? read.value.map((row) => row.category_id) : null;
    },

    async follow(userId, categoryIds) {
      const saved = await attempt("[account] follow", () =>
        reader((tx) =>
          tx
            .insertInto("user_favorite_categories")
            .values(categoryIds.map((id) => ({ user_id: userId, category_id: id })))
            .onConflict((conflict) => conflict.doNothing())
            .execute(),
        ),
      );

      return saved.ok;
    },

    async unfollow(userId, categoryIds) {
      const removed = await attempt("[account] unfollow", () =>
        reader((tx) =>
          tx
            .deleteFrom("user_favorite_categories")
            .where("user_id", "=", userId)
            .where("category_id", "in", categoryIds)
            .execute(),
        ),
      );

      return removed.ok;
    },
  };
}

/**
 * Suppression du compte : hors de portée du lecteur, qui n'a accès ni à son
 * compte de connexion ni aux validations. À n'appeler que pour son propre compte.
 */
export function createDeletionRepository(): DeletionRepository | null {
  const accounts = getAccounts();
  const database = getDatabase();

  if (!accounts || !database) {
    return null;
  }

  /** `null` si l'opération a échoué. */
  async function valueOf<T>(operation: string, run: () => Promise<T>): Promise<T | null> {
    const outcome = await attempt(`[account] ${operation}`, run);
    return outcome.ok ? outcome.value : null;
  }

  return {
    async getRole(userId) {
      const row = await valueOf("role read", () =>
        database.asService((tx) =>
          tx
            .selectFrom("user_roles")
            .select("role")
            .where("user_id", "=", userId)
            .executeTakeFirst(),
        ),
      );

      return row?.role ?? null;
    },

    hasValidations: (userId) =>
      valueOf("validation check", () =>
        database.asService(async (tx) => {
          const article = await tx
            .selectFrom("articles")
            .select("id")
            .where("validated_by", "=", userId)
            .limit(1)
            .executeTakeFirst();
          const translation = await tx
            .selectFrom("article_translations")
            .select("article_id")
            .where("validated_by", "=", userId)
            .limit(1)
            .executeTakeFirst();

          return Boolean(article ?? translation);
        }),
      ),

    async checkPassword({ id, email }, password) {
      const checked = await valueOf("password check", () =>
        limitLogin(
          email,
          () => accounts.checkPassword(id, password),
          (isCorrect) => !isCorrect,
        ),
      );

      if (!checked) {
        return "error";
      }

      if (checked.limited) {
        return "rate_limited";
      }

      return checked.result ? "ok" : "invalid";
    },

    async cancelBilling(userId) {
      const store = createBillingStore();
      const stripe = getStripe();

      return store
        ? cancelBeforeDeletion(userId, {
            store,
            gateway: stripe ? createBillingGateway(stripe) : null,
          })
        : false;
    },

    async deleteUser(userId) {
      const deleted = await valueOf("account deletion", async () => {
        await accounts.deleteUser(userId);
        return true;
      });

      return deleted === true;
    },
  };
}
