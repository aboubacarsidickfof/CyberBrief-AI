import "server-only";

import { sql } from "kysely";

import { monthStartIso } from "@/lib/ai/fingerprint";
import { getServerEnv } from "@/lib/env.server";
import type { MonitoringFilters } from "@/lib/validation/admin-monitoring";
import { readMonthlyUsage, type MonthlyUsage } from "@/server/ai/usage";
import { isIngestStuck, resolveProcessingStartedAt } from "@/server/automation/ingest";
import { attempt } from "@/server/db/attempt";
import { callFunction } from "@/server/db/call";
import { getReader, type Reader } from "@/server/db/reader";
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

export async function getMonthlyAiCost(): Promise<{
  usage: MonthlyUsage | null;
  budgetUsd: number;
}> {
  const reader = await getReader();

  return {
    usage: reader ? await readMonthlyUsage(reader, monthStartIso()) : null,
    budgetUsd: getServerEnv().OPENAI_MONTHLY_BUDGET_USD,
  };
}

/** Chiffres seulement ; la fonction SQL vérifie elle-même le rôle. */
export async function getNewsletterStats(): Promise<NewsletterStatsRow | null> {
  const reader = await getReader();

  if (!reader) {
    return null;
  }

  const read = await attempt("[admin] newsletter stats", () =>
    reader((tx) => callFunction(tx, "newsletter_stats", {})),
  );

  return (read.ok && read.value[0]) || null;
}

export async function getMonitoringRows(
  filters: MonitoringFilters,
): Promise<MonitoringRows | null> {
  const reader = await getReader();

  if (!reader) {
    return null;
  }

  const read = await attempt(`[admin] monitoring read (${filters.view})`, () => {
    switch (filters.view) {
      case "items":
        return listItems(reader, filters);
      case "analyses":
        return listAnalyses(reader, filters);
      case "logs":
        return listLogs(reader, filters);
    }
  });

  return read.ok ? read.value : null;
}

type FiltersOf<V extends MonitoringFilters["view"]> = Extract<MonitoringFilters, { view: V }>;

const offsetOf = (page: number) => (page - 1) * PAGE_SIZE;
const pagesOf = (total: number) => Math.max(1, Math.ceil(total / PAGE_SIZE));

function listItems(reader: Reader, filters: FiltersOf<"items">): Promise<MonitoringRows> {
  return reader(async (tx) => {
    let query = tx
      .selectFrom("ingest_items")
      .leftJoin("sources", "sources.id", "ingest_items.source_id");

    if (filters.status === "attention") {
      query = query.where("ingest_items.status", "in", ["failed", "processing"]);
    } else if (filters.status !== "all") {
      query = query.where("ingest_items.status", "=", filters.status);
    }

    const { total } = await query
      .select((eb) => eb.fn.countAll<number>().as("total"))
      .executeTakeFirstOrThrow();
    const rows = await query
      .select([
        "ingest_items.id",
        "ingest_items.title",
        "ingest_items.canonical_url",
        "ingest_items.status",
        "ingest_items.attempts",
        "ingest_items.error_message",
        "ingest_items.received_at",
        "ingest_items.article_id",
        "sources.name as sourceName",
        sql<string | null>`ingest_items.raw_payload ->> 'processingStartedAt'`.as("startedAt"),
      ])
      .orderBy("ingest_items.received_at", "desc")
      .orderBy("ingest_items.id")
      .limit(PAGE_SIZE)
      .offset(offsetOf(filters.page))
      .execute();
    const now = new Date();

    return {
      view: "items",
      totalPages: pagesOf(total),
      rows: rows.map(({ startedAt, ...item }) => ({
        ...item,
        isStuck: isIngestStuck(
          item.status,
          resolveProcessingStartedAt({ processingStartedAt: startedAt }, item.received_at),
          now,
        ),
      })),
    };
  });
}

function listAnalyses(reader: Reader, filters: FiltersOf<"analyses">): Promise<MonitoringRows> {
  return reader(async (tx) => {
    let query = tx
      .selectFrom("ai_analyses")
      .leftJoin("ingest_items", "ingest_items.id", "ai_analyses.ingest_item_id");

    if (filters.status !== "all") {
      query = query.where("ai_analyses.status", "=", filters.status);
    }

    const { total } = await query
      .select((eb) => eb.fn.countAll<number>().as("total"))
      .executeTakeFirstOrThrow();
    const rows = await query
      .select([
        "ai_analyses.id",
        "ai_analyses.level",
        "ai_analyses.status",
        "ai_analyses.model",
        "ai_analyses.input_tokens",
        "ai_analyses.output_tokens",
        "ai_analyses.estimated_cost_usd",
        "ai_analyses.error_message",
        "ai_analyses.created_at",
        "ai_analyses.article_id",
        // Une analyse en échec n'a pas d'article : le titre est celui de l'élément reçu.
        "ingest_items.title",
      ])
      .orderBy("ai_analyses.created_at", "desc")
      .orderBy("ai_analyses.id")
      .limit(PAGE_SIZE)
      .offset(offsetOf(filters.page))
      .execute();

    return { view: "analyses", totalPages: pagesOf(total), rows };
  });
}

function listLogs(reader: Reader, filters: FiltersOf<"logs">): Promise<MonitoringRows> {
  return reader(async (tx) => {
    let query = tx
      .selectFrom("automation_logs")
      .leftJoin("sources", "sources.id", "automation_logs.source_id");

    if (filters.status !== "all") {
      query = query.where("automation_logs.status", "=", filters.status);
    }

    const { total } = await query
      .select((eb) => eb.fn.countAll<number>().as("total"))
      .executeTakeFirstOrThrow();
    const rows = await query
      .select([
        "automation_logs.id",
        "automation_logs.run_id",
        "automation_logs.workflow_name",
        "automation_logs.step",
        "automation_logs.status",
        "automation_logs.message",
        "automation_logs.error_details",
        "automation_logs.created_at",
        "sources.name as sourceName",
      ])
      .orderBy("automation_logs.created_at", "desc")
      .orderBy("automation_logs.id", "desc")
      .limit(PAGE_SIZE)
      .offset(offsetOf(filters.page))
      .execute();

    return { view: "logs", totalPages: pagesOf(total), rows };
  });
}
