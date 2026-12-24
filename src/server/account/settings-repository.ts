import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ProfilePatch } from "@/lib/validation/account";
import { cancelBeforeDeletion } from "@/server/billing/billing";
import { createBillingStore } from "@/server/billing/store";
import { createBillingGateway, getStripe } from "@/server/billing/stripe";
import { getAccounts } from "@/server/auth";
import { getDatabase } from "@/server/db";
import { limitLogin } from "@/server/security/limits";

import type { AccountRepository, DeletionRepository } from "./settings";

type QueryError = { code?: string } | null;

function succeeded(operation: string, error: QueryError): boolean {
  if (error) {
    console.error(`[account] ${operation} failed`, { code: error.code });
  }

  return !error;
}

/** Réglages du lecteur : tout passe par sa session, donc par la RLS. */
export async function createAccountRepository(): Promise<
  | (AccountRepository & {
      updateProfile: (userId: string, patch: ProfilePatch) => Promise<boolean>;
    })
  | null
> {
  const session = await createSupabaseServerClient();

  if (!session) {
    return null;
  }

  return {
    async updateProfile(userId, patch) {
      const { data, error } = await session
        .from("profiles")
        .update(patch)
        .eq("id", userId)
        .select("id")
        .maybeSingle();

      return succeeded("profile update", error) && data !== null;
    },

    async listActiveCategoryIds() {
      const { data, error } = await session.from("categories").select("id").eq("is_active", true);

      return succeeded("category list", error) ? (data ?? []).map((row) => row.id) : null;
    },

    async listFollowedCategoryIds(userId) {
      const { data, error } = await session
        .from("user_favorite_categories")
        .select("category_id")
        .eq("user_id", userId);

      return succeeded("followed list", error) ? (data ?? []).map((row) => row.category_id) : null;
    },

    async follow(userId, categoryIds) {
      const { error } = await session.from("user_favorite_categories").upsert(
        categoryIds.map((categoryId) => ({ user_id: userId, category_id: categoryId })),
        { onConflict: "user_id,category_id", ignoreDuplicates: true },
      );

      return succeeded("follow", error);
    },

    async unfollow(userId, categoryIds) {
      const { error } = await session
        .from("user_favorite_categories")
        .delete()
        .eq("user_id", userId)
        .in("category_id", categoryIds);

      return succeeded("unfollow", error);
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
  async function attempt<T>(operation: string, run: () => Promise<T>): Promise<T | null> {
    try {
      return await run();
    } catch (error) {
      succeeded(operation, error as { code?: string });
      return null;
    }
  }

  return {
    async getRole(userId) {
      const row = await attempt("role read", () =>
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
      attempt("validation check", () =>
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
      const checked = await attempt("password check", () =>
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
      const deleted = await attempt("account deletion", async () => {
        await accounts.deleteUser(userId);
        return true;
      });

      return deleted === true;
    },
  };
}
