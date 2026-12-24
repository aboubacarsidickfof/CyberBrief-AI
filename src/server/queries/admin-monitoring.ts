import "server-only";

import { monthStartIso } from "@/lib/ai/fingerprint";
import { getServerEnv } from "@/lib/env.server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { MonitoringFilters } from "@/lib/validation/admin-monitoring";
import { readMonthlyUsage, type MonthlyUsage } from "@/server/ai/usage";
import { isIngestStuck, resolveProcessingStartedAt } from "@/server/automation/ingest";
import type {
  AiAnalysisRow,
  AutomationLogRow,
  IngestItemRow,
  NewsletterStatsRow,
} from "@/types/database";

/** Lectures du suivi, avec la session de l'administrateur (RLS). */

const PAGE_SIZE = 20;

export type MonitoredItem = Pick<
  IngestItemRow,
  | "id"
  | "title"
  | "canonical_url"
  | "status"
  | "attempts"
  | "error_message"
  | "received_at"
  | "article_id"
> & { sourceName: string | null; isStuck: boolean };

export type MonitoredAnalysis = Pick<
  AiAnalysisRow,
  | "id"
  | "level"
  | "status"
  | "model"
  | "input_tokens"
  | "output_tokens"
  | "estimated_cost_usd"
  | "error_message"
  | "created_at"
  | "article_id"
> & { title: string | null };

export type MonitoredLog = Pick<
  AutomationLogRow,
  "id" | "run_id" | "workflow_name" | "step" | "status" | "message" | "error_details" | "created_at"
> & { sourceName: string | null };

export type MonitoringRows = (
  | { view: "items"; rows: MonitoredItem[] }
  | { view: "analyses"; rows: MonitoredAnalysis[] }
  | { view: "logs"; rows: MonitoredLog[] }
) & { totalPages: number };

type SessionClient = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

export async function getMonthlyAiCost(): Promise<{
  usage: MonthlyUsage | null;
  budgetUsd: number;
}> {
  const supabase = await createSupabaseServerClient();

  return {
    usage: supabase ? await readMonthlyUsage(supabase, monthStartIso()) : null,
    budgetUsd: getServerEnv().OPENAI_MONTHLY_BUDGET_USD,
  };
}

/** Chiffres seulement ; la fonction SQL vérifie elle-même le rôle. */
export async function getNewsletterStats(): Promise<NewsletterStatsRow | null> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase.rpc("newsletter_stats", {});

  if (error) {
    console.error("[admin] newsletter stats failed", { code: error.code });
    return null;
  }

  return data[0] ?? null;
}

export async function getMonitoringRows(
  filters: MonitoringFilters,
): Promise<MonitoringRows | null> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return null;
  }

  switch (filters.view) {
    case "items":
      return listItems(supabase, filters);
    case "analyses":
      return listAnalyses(supabase, filters);
    case "logs":
      return listLogs(supabase, filters);
  }
}

type FiltersOf<V extends MonitoringFilters["view"]> = Extract<MonitoringFilters, { view: V }>;

function pageRange(page: number): [number, number] {
  return [(page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1];
}

const pagesOf = (count: number | null) => Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));

/** Une page au-delà du dernier résultat (PGRST103) est vide, pas en erreur. */
function isFailure(error: { code: string } | null): boolean {
  if (!error || error.code === "PGRST103") {
    return false;
  }

  console.error("[admin] monitoring read failed", { code: error.code });
  return true;
}

async function listItems(
  supabase: SessionClient,
  filters: FiltersOf<"items">,
): Promise<MonitoringRows | null> {
  let query = supabase
    .from("ingest_items")
    .select(
      "id, title, canonical_url, status, attempts, error_message, received_at, article_id, source_id, startedAt:raw_payload->>processingStartedAt",
      { count: "exact" },
    );

  if (filters.status === "attention") {
    query = query.in("status", ["failed", "processing"]);
  } else if (filters.status !== "all") {
    query = query.eq("status", filters.status);
  }

  const [{ data, error, count }, names] = await Promise.all([
    query
      .order("received_at", { ascending: false })
      .order("id", { ascending: true })
      .range(...pageRange(filters.page)),
    readSourceNames(supabase),
  ]);

  if (isFailure(error)) {
    return null;
  }

  const now = new Date();

  return {
    view: "items",
    totalPages: pagesOf(count),
    rows: (data ?? []).map(({ source_id, startedAt, ...item }) => ({
      ...item,
      sourceName: (source_id && names.get(source_id)) || null,
      isStuck: isIngestStuck(
        item.status,
        resolveProcessingStartedAt({ processingStartedAt: startedAt }, item.received_at),
        now,
      ),
    })),
  };
}

async function listAnalyses(
  supabase: SessionClient,
  filters: FiltersOf<"analyses">,
): Promise<MonitoringRows | null> {
  let query = supabase
    .from("ai_analyses")
    .select(
      "id, level, status, model, input_tokens, output_tokens, estimated_cost_usd, error_message, created_at, article_id, ingest_item_id",
      { count: "exact" },
    );

  if (filters.status !== "all") {
    query = query.eq("status", filters.status);
  }

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(...pageRange(filters.page));

  if (isFailure(error)) {
    return null;
  }

  // Le titre vient de l'élément reçu : une analyse en échec n'a pas d'article.
  const itemIds = (data ?? []).flatMap(({ ingest_item_id }) => ingest_item_id ?? []);
  const items =
    itemIds.length > 0
      ? await supabase.from("ingest_items").select("id, title").in("id", itemIds)
      : null;
  const titles = new Map(items?.data?.map((row) => [row.id, row.title]));

  return {
    view: "analyses",
    totalPages: pagesOf(count),
    rows: (data ?? []).map(({ ingest_item_id, ...analysis }) => ({
      ...analysis,
      title: (ingest_item_id && titles.get(ingest_item_id)) || null,
    })),
  };
}

async function listLogs(
  supabase: SessionClient,
  filters: FiltersOf<"logs">,
): Promise<MonitoringRows | null> {
  let query = supabase
    .from("automation_logs")
    .select(
      "id, run_id, workflow_name, step, status, message, error_details, created_at, source_id",
      { count: "exact" },
    );

  if (filters.status !== "all") {
    query = query.eq("status", filters.status);
  }

  const [{ data, error, count }, names] = await Promise.all([
    query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(...pageRange(filters.page)),
    readSourceNames(supabase),
  ]);

  if (isFailure(error)) {
    return null;
  }

  return {
    view: "logs",
    totalPages: pagesOf(count),
    rows: (data ?? []).map(({ source_id, ...log }) => ({
      ...log,
      sourceName: (source_id && names.get(source_id)) || null,
    })),
  };
}

async function readSourceNames(supabase: SessionClient): Promise<Map<string, string>> {
  const { data } = await supabase.from("sources").select("id, name");
  return new Map(data?.map((row) => [row.id, row.name]));
}
