import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { createAdminLogWriter } from "./log";
import type { UserRepository } from "./users";

/** Dépôt des rôles : lecture et écriture avec la session de l'administrateur (RLS). */
export async function createUserRepository(): Promise<UserRepository | null> {
  const session = await createSupabaseServerClient();
  const trusted = createSupabaseAdminClient();

  if (!session || !trusted) {
    return null;
  }

  return {
    ...createAdminLogWriter(trusted),

    async getUserRole(id) {
      const { data, error } = await session
        .from("user_roles")
        .select("role, updated_at")
        .eq("user_id", id)
        .maybeSingle();

      if (error) {
        return { status: "error" };
      }

      return data
        ? { status: "ok", role: data.role, version: data.updated_at }
        : { status: "not_found" };
    },

    async updateUserRole(id, version, role, grantedBy) {
      const { data, error } = await session
        .from("user_roles")
        .update({ role, granted_by: grantedBy })
        .eq("user_id", id)
        .eq("updated_at", version)
        .select("user_id")
        .maybeSingle();

      if (error) {
        console.error("[admin] role update failed", { id, code: error.code });
        return "error";
      }

      return data ? "updated" : "conflict";
    },
  };
}
