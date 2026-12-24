import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { createAdminLogWriter } from "./log";
import type { ReviewRepository } from "./review";

/**
 * Dépôt de relecture. Les articles sont écrits avec la session de
 * l'administrateur : la RLS (`is_admin()`) reste active. `service_role` sert à
 * écrire `admin_logs` et à lire l'article entier : `deep_analysis` n'est lisible
 * par aucun client. L'action vérifie le rôle avant de créer ce dépôt.
 */
export async function createReviewRepository(): Promise<ReviewRepository | null> {
  const session = await createSupabaseServerClient();
  const trusted = createSupabaseAdminClient();

  if (!session || !trusted) {
    return null;
  }

  return {
    ...createAdminLogWriter(trusted),

    async getArticle(id) {
      const { data, error } = await trusted.from("articles").select("*").eq("id", id).maybeSingle();

      if (error) {
        return { status: "error" };
      }

      return data ? { status: "ok", article: data } : { status: "not_found" };
    },

    async updateArticle(id, version, patch) {
      const { data, error } = await session
        .from("articles")
        .update(patch)
        .eq("id", id)
        .eq("updated_at", version)
        .select("id")
        .maybeSingle();

      if (error) {
        console.error("[admin] article update failed", { id, code: error.code });
        return "error";
      }

      return data ? "updated" : "conflict";
    },

    async setCategories(id, categoryIds) {
      if (categoryIds.length > 0) {
        const { error } = await session.from("article_categories").upsert(
          categoryIds.map((category_id) => ({ article_id: id, category_id })),
          { onConflict: "article_id,category_id", ignoreDuplicates: true },
        );

        if (error) {
          return false;
        }
      }

      let removal = session.from("article_categories").delete().eq("article_id", id);

      if (categoryIds.length > 0) {
        removal = removal.not("category_id", "in", `(${categoryIds.join(",")})`);
      }

      return !(await removal).error;
    },

    async sendAlerts(id) {
      const { error } = await trusted.rpc("notify_article_alerts", { p_article_id: id });

      if (error) {
        console.error("[admin] alert notification failed", { id, code: error.code });
      }

      return !error;
    },
  };
}
