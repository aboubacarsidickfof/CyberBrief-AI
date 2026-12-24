import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

/** Trace d'une action d'administration (`admin_logs`), commune à toutes les fiches. */
export type AdminLogEntry = {
  actor_id: string;
  action: `${"article" | "source"}.${string}`;
  entity_type: "article" | "source";
  entity_id: string;
  metadata: Record<string, unknown>;
};

export type AdminLogWriter = {
  /** Retourne l'identifiant de la trace, ou `null` en cas d'échec. */
  insertLog(entry: AdminLogEntry): Promise<number | null>;
  markLogFailed(id: number, entry: AdminLogEntry, outcome: "conflict" | "error"): Promise<void>;
};

/** `admin_logs` n'est accessible en écriture qu'au client `service_role`. */
export function createAdminLogWriter(trusted: SupabaseClient<Database>): AdminLogWriter {
  return {
    async insertLog(entry) {
      const { data, error } = await trusted.from("admin_logs").insert(entry).select("id").single();

      return error || !data ? null : data.id;
    },

    async markLogFailed(id, entry, outcome) {
      const { error } = await trusted
        .from("admin_logs")
        .update({ metadata: { ...entry.metadata, outcome } })
        .eq("id", id);

      if (error) {
        console.error("[admin] log annotation failed", { id, code: error.code });
      }
    },
  };
}
