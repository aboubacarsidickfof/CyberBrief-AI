import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

/** Trace d'une action d'administration (`admin_logs`), commune à toutes les fiches. */
export type AdminLogEntry = {
  actor_id: string;
  action: `${"article" | "source" | "user" | "category" | "translation"}.${string}`;
  /** Une traduction est tracée sur son article. */
  entity_type: "article" | "source" | "user" | "category";
  entity_id: string;
  metadata: Record<string, unknown>;
};

export type AdminLogWriter = {
  /** Retourne l'identifiant de la trace, ou `null` en cas d'échec. */
  insertLog(entry: AdminLogEntry): Promise<number | null>;
  markLogFailed(id: number, entry: AdminLogEntry, outcome: "conflict" | "error"): Promise<void>;
};

type WriteOutcome = "created" | "updated" | "conflict" | "slug_taken" | "error";

/** Écrit la trace, puis la modification ; un échec annote la trace, sans la supprimer. */
export async function traced<O extends WriteOutcome>(
  writer: AdminLogWriter,
  entry: AdminLogEntry,
  write: () => Promise<O>,
): Promise<{ status: "ok" | "unavailable" | Exclude<O, "created" | "updated" | "error"> }> {
  const logId = await writer.insertLog(entry);

  if (logId === null) {
    return { status: "unavailable" };
  }

  const outcome = await write();

  if (outcome === "created" || outcome === "updated") {
    return { status: "ok" };
  }

  await writer.markLogFailed(logId, entry, outcome === "error" ? "error" : "conflict");

  return {
    status:
      outcome === "error"
        ? "unavailable"
        : (outcome as Exclude<O, "created" | "updated" | "error">),
  };
}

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
