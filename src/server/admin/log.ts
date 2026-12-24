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
