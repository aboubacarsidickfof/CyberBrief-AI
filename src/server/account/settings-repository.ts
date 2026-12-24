import "server-only";

import { createClient } from "@supabase/supabase-js";
import { headers } from "next/headers";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { visitorFetch } from "@/lib/supabase/visitor";
import type { ProfilePatch } from "@/lib/validation/account";
import { cancelBeforeDeletion } from "@/server/billing/billing";
import { createBillingStore } from "@/server/billing/store";
import { createBillingGateway, getStripe } from "@/server/billing/stripe";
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
 * Suppression du compte : `service_role`, car le lecteur n'a accès ni à
 * `auth.users` ni aux validations. À n'appeler que pour son propre compte.
 */
export function createDeletionRepository(): DeletionRepository | null {
  const trusted = createSupabaseAdminClient();
  const config = getSupabasePublicConfig();

  if (!trusted || !config) {
    return null;
  }

  return {
    async getRole(userId) {
      const { data, error } = await trusted
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .maybeSingle();

      return succeeded("role read", error) ? (data?.role ?? null) : null;
    },

    async hasValidations(userId) {
      const [articles, translations] = await Promise.all([
        trusted.from("articles").select("id").eq("validated_by", userId).limit(1),
        trusted
          .from("article_translations")
          .select("article_id")
          .eq("validated_by", userId)
          .limit(1),
      ]);

      if (!succeeded("validation check", articles.error ?? translations.error)) {
        return null;
      }

      return Boolean(articles.data?.length || translations.data?.length);
    },

    async checkPassword(email, password) {
      // Client isolé : la session du lecteur n'est ni lue ni remplacée.
      const probe = createClient(config.url, config.publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        global: { fetch: visitorFetch(config, await headers()) },
      });
      const attempt = await limitLogin(
        email,
        () => probe.auth.signInWithPassword({ email, password }),
        ({ error }) => error?.code === "invalid_credentials",
      );

      if (attempt.limited) {
        return "rate_limited";
      }

      const { error } = attempt.result;

      if (!error) {
        await probe.auth.signOut({ scope: "local" });
        return "ok";
      }

      if (error.status === 429) {
        return "rate_limited";
      }

      if (error.code === "invalid_credentials") {
        return "invalid";
      }

      console.error("[account] password check failed", { code: error.code });
      return "error";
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
      const { error } = await trusted.auth.admin.deleteUser(userId);
      return succeeded("account deletion", error);
    },
  };
}
