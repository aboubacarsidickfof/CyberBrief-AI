import "server-only";

import { getDatabase } from "@/server/db";
import { attempt } from "@/server/db/attempt";
import { getReader } from "@/server/db/reader";
import type { SourceRow } from "@/types/database";

/** Lectures des sources. Les appelants vérifient d'abord le rôle avec `requireAdmin()`. */

const FAILURE_WINDOW_MS = 30 * 24 * 3600 * 1000;

export type AdminSourceSummary = Pick<
  SourceRow,
  "id" | "name" | "slug" | "kind" | "reliability" | "is_active"
> & { lastReceivedAt: string | null; recentFailures: number };

export async function listAdminSources(): Promise<AdminSourceSummary[] | null> {
  const reader = await getReader();

  if (!reader) {
    return null;
  }

  const since = new Date(Date.now() - FAILURE_WINDOW_MS).toISOString();
  const read = await attempt("[admin] source list", () =>
    reader((tx) =>
      tx
        .selectFrom("sources")
        .select((eb) => [
          "id",
          "name",
          "slug",
          "kind",
          "reliability",
          "is_active",
          eb
            .selectFrom("ingest_items as item")
            .select((item) => item.fn.max("item.received_at").as("latest"))
            .whereRef("item.source_id", "=", "sources.id")
            .as("lastReceivedAt"),
          eb
            .selectFrom("ingest_items as item")
            .select((item) => item.fn.countAll<number>().as("failures"))
            .whereRef("item.source_id", "=", "sources.id")
            .where("item.status", "=", "failed")
            .where("item.received_at", ">=", since)
            .as("recentFailures"),
        ])
        .orderBy("name")
        .execute(),
    ),
  );

  return read.ok
    ? read.value.map((row) => ({ ...row, recentFailures: row.recentFailures ?? 0 }))
    : null;
}

export type AdminSourceResult =
  { status: "ok"; source: SourceRow } | { status: "not_found" } | { status: "unavailable" };

/** `service_role` : `feed_url` et `gmail_label` ne sont lisibles par aucun compte. */
export async function getAdminSource(id: string): Promise<AdminSourceResult> {
  const database = getDatabase();

  if (!database) {
    return { status: "unavailable" };
  }

  const read = await attempt("[admin] source read", () =>
    database.asService((tx) =>
      tx.selectFrom("sources").selectAll().where("id", "=", id).executeTakeFirst(),
    ),
  );

  if (!read.ok) {
    return { status: "unavailable" };
  }

  return read.value ? { status: "ok", source: read.value } : { status: "not_found" };
}
