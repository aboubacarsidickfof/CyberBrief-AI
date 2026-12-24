import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { TRANSLATION_LOCALE } from "@/lib/validation/admin-translations";
import type { TranslateRepository } from "@/server/ai/translate";
import { readMonthlyUsage } from "@/server/ai/usage";

import { createAdminLogWriter } from "./log";

/**
 * Dépôt de la traduction anglaise. L'écriture passe par la session de
 * l'administrateur (RLS). `service_role` lit les textes entiers (`deep_analysis`
 * n'est lisible par aucun client) et écrit `ai_analyses` et `admin_logs`.
 * L'action vérifie le rôle avant de créer ce dépôt.
 */
export async function createTranslationRepository(): Promise<TranslateRepository | null> {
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

    async getTranslation(articleId) {
      const { data, error } = await trusted
        .from("article_translations")
        .select("*")
        .eq("article_id", articleId)
        .eq("locale", TRANSLATION_LOCALE)
        .maybeSingle();

      return error ? { status: "error" } : { status: "ok", translation: data };
    },

    async getMonthlySpendUsd(monthStartIso) {
      return (await readMonthlyUsage(trusted, monthStartIso))?.totalUsd ?? null;
    },

    async insertAnalysis(row) {
      const { error } = await trusted.from("ai_analyses").insert(row);

      if (error) {
        console.error("[admin] translation usage not recorded", { code: error.code });
      }

      return !error;
    },

    async saveTranslation(articleId, version, patch) {
      const table = session.from("article_translations");
      const { data, error } =
        version === null
          ? await table
              .insert({ article_id: articleId, locale: TRANSLATION_LOCALE, ...patch })
              .select("article_id")
              .maybeSingle()
          : await table
              .update(patch)
              .eq("article_id", articleId)
              .eq("locale", TRANSLATION_LOCALE)
              .eq("updated_at", version)
              .select("article_id")
              .maybeSingle();

      // 23505 : une traduction a été créée entre-temps.
      if (error && error.code !== "23505") {
        console.error("[admin] translation write failed", { articleId, code: error.code });
        return "error";
      }

      return data ? (version === null ? "created" : "updated") : "conflict";
    },
  };
}
