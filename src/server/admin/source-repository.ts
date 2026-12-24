import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { createAdminLogWriter } from "./log";
import type { SourceRepository } from "./sources";

/**
 * Dépôt des sources. L'écriture passe par la session de l'administrateur
 * (RLS). La lecture complète utilise `service_role` : `feed_url` et
 * `gmail_label` ne sont lisibles par aucun client. L'action vérifie le rôle
 * avant de créer ce dépôt.
 */
export async function createSourceRepository(): Promise<SourceRepository | null> {
  const session = await createSupabaseServerClient();
  const trusted = createSupabaseAdminClient();

  if (!session || !trusted) {
    return null;
  }

  return {
    ...createAdminLogWriter(trusted),

    async getSource(id) {
      const { data, error } = await trusted.from("sources").select("*").eq("id", id).maybeSingle();

      if (error) {
        return { status: "error" };
      }

      return data ? { status: "ok", source: data } : { status: "not_found" };
    },

    async insertSource(row) {
      const { error } = await session.from("sources").insert(row).select("id").single();

      if (!error) {
        return "created";
      }

      if (error.code === "23505") {
        return "slug_taken";
      }

      console.error("[admin] source insert failed", { code: error.code });
      return "error";
    },

    async updateSource(id, version, patch) {
      const { data, error } = await session
        .from("sources")
        .update(patch)
        .eq("id", id)
        .eq("updated_at", version)
        .select("id")
        .maybeSingle();

      if (error) {
        console.error("[admin] source update failed", { id, code: error.code });
        return "error";
      }

      return data ? "updated" : "conflict";
    },
  };
}
