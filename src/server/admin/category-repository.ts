import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getAdminCategory } from "@/server/queries/admin-categories";

import type { CategoryRepository } from "./categories";
import { createAdminLogWriter } from "./log";

/** Dépôt des catégories : lecture et écriture avec la session de l'administrateur (RLS). */
export async function createCategoryRepository(): Promise<CategoryRepository | null> {
  const session = await createSupabaseServerClient();
  const trusted = createSupabaseAdminClient();

  if (!session || !trusted) {
    return null;
  }

  return {
    ...createAdminLogWriter(trusted),
    getCategory: getAdminCategory,

    async insertCategory(row) {
      const { error } = await session.from("categories").insert(row).select("id").single();

      if (!error) {
        return "created";
      }

      if (error.code === "23505") {
        return "slug_taken";
      }

      console.error("[admin] category insert failed", { code: error.code });
      return "error";
    },

    async updateCategory(id, version, patch) {
      const { data, error } = await session
        .from("categories")
        .update(patch)
        .eq("id", id)
        .eq("updated_at", version)
        .select("id")
        .maybeSingle();

      if (error) {
        console.error("[admin] category update failed", { id, code: error.code });
        return "error";
      }

      return data ? "updated" : "conflict";
    },

    async saveTexts(id, texts) {
      const { error } = await session.from("category_translations").upsert(
        [
          { category_id: id, locale: "fr", ...texts.fr },
          { category_id: id, locale: "en", ...texts.en },
        ],
        { onConflict: "category_id,locale" },
      );

      if (error) {
        console.error("[admin] category texts failed", { id, code: error.code });
      }

      return !error;
    },
  };
}
