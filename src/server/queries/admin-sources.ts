import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { SourceRow } from "@/types/database";

/** Lectures des sources. Les appelants vérifient d'abord le rôle avec `requireAdmin()`. */

const FAILURE_WINDOW_MS = 30 * 24 * 3600 * 1000;

export type AdminSourceSummary = Pick<
  SourceRow,
  "id" | "name" | "slug" | "kind" | "reliability" | "is_active"
> & { lastReceivedAt: string | null; recentFailures: number };

export async function listAdminSources(): Promise<AdminSourceSummary[] | null> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase
    .from("sources")
    .select("id, name, slug, kind, reliability, is_active")
    .order("name", { ascending: true });

  if (error) {
    console.error("[admin] source list failed", { code: error.code });
    return null;
  }

  const since = new Date(Date.now() - FAILURE_WINDOW_MS).toISOString();
  const summaries = await Promise.all(
    data.map(async (source) => {
      const [latest, failures] = await Promise.all([
        supabase
          .from("ingest_items")
          .select("received_at")
          .eq("source_id", source.id)
          .order("received_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("ingest_items")
          .select("id", { count: "exact", head: true })
          .eq("source_id", source.id)
          .eq("status", "failed")
          .gte("received_at", since),
      ]);

      if (latest.error || failures.error || failures.count === null) {
        return null;
      }

      return {
        ...source,
        lastReceivedAt: latest.data?.received_at ?? null,
        recentFailures: failures.count,
      };
    }),
  );
  const complete = summaries.filter((summary) => summary !== null);

  return complete.length === summaries.length ? complete : null;
}

export type AdminSourceResult =
  { status: "ok"; source: SourceRow } | { status: "not_found" } | { status: "unavailable" };

/** `service_role` : `feed_url` et `gmail_label` ne sont lisibles par aucun client. */
export async function getAdminSource(id: string): Promise<AdminSourceResult> {
  const { data, error } = (await createSupabaseAdminClient()
    ?.from("sources")
    .select("*")
    .eq("id", id)
    .maybeSingle()) ?? { data: null, error: { code: "not_configured" } };

  if (error) {
    console.error("[admin] source read failed", { code: error.code });
    return { status: "unavailable" };
  }

  return data ? { status: "ok", source: data } : { status: "not_found" };
}
