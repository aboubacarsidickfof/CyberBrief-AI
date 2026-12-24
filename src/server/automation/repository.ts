import "server-only";

import { getDatabase, type Tx } from "@/server/db";
import { ALREADY_EXISTS, attempt } from "@/server/db/attempt";
import { toRow } from "@/server/db/json";

import { resolveProcessingStartedAt, type AutomationIngestRepository } from "./ingest";
import type { AutomationLogRepository } from "./logs";

/**
 * Dépôt de l'automatisation (`service_role`).
 *
 * Aucun compte, même administrateur, n'écrit dans `ingest_items` ni dans
 * `automation_logs` : seul le webhook signé le fait.
 */
export type AutomationRepository = AutomationIngestRepository & AutomationLogRepository;

export function createAutomationRepository(): AutomationRepository | null {
  const database = getDatabase();

  if (!database) {
    return null;
  }

  const run = <T>(label: string, work: (tx: Tx) => Promise<T>, expected?: string) =>
    attempt(`[automation] ${label}`, () => database.asService(work), expected);

  return {
    async findSourceBySlug(slug) {
      const read = await run("source lookup", (tx) =>
        tx
          .selectFrom("sources")
          .select(["id", "slug", "name", "is_active as isActive"])
          .where("slug", "=", slug)
          .executeTakeFirst(),
      );

      if (!read.ok) {
        return { status: "error" };
      }

      return read.value ? { status: "ok", source: read.value } : { status: "not_found" };
    },

    async findIngestItemByUrlHash(urlHash) {
      const read = await run("item lookup", (tx) =>
        tx
          .selectFrom("ingest_items")
          .select(["id", "status", "article_id", "attempts", "raw_payload", "received_at"])
          .where("url_hash", "=", urlHash)
          .executeTakeFirst(),
      );

      if (!read.ok) {
        return { status: "error" };
      }

      if (!read.value) {
        return { status: "not_found" };
      }

      const { id, status, article_id, attempts, raw_payload, received_at } = read.value;

      return {
        status: "ok",
        item: {
          id,
          status,
          articleId: article_id,
          attempts,
          processingStartedAt: resolveProcessingStartedAt(raw_payload, received_at),
        },
      };
    },

    async insertIngestItem(row) {
      const saved = await run(
        "item insert",
        (tx) =>
          tx
            .insertInto("ingest_items")
            .values(toRow(row))
            .returning("id")
            .executeTakeFirstOrThrow(),
        ALREADY_EXISTS,
      );

      if (saved.ok) {
        return { status: "created", id: saved.value.id };
      }

      return { status: saved.code === ALREADY_EXISTS ? "duplicate" : "error" };
    },

    async claimIngestItem(expected, patch) {
      const claimed = await run("item claim", (tx) =>
        tx
          .updateTable("ingest_items")
          .set(toRow(patch))
          .where("id", "=", expected.id)
          .where("status", "=", expected.status)
          .where("attempts", "=", expected.attempts)
          .returning("id")
          .executeTakeFirst(),
      );

      if (!claimed.ok) {
        return "error";
      }

      return claimed.value ? "claimed" : "lost";
    },

    async updateIngestItem(id, patch) {
      const saved = await run("item update", (tx) =>
        tx
          .updateTable("ingest_items")
          .set(toRow(patch))
          .where("id", "=", id)
          .returning("id")
          .executeTakeFirst(),
      );

      return saved.ok && saved.value !== undefined;
    },

    async recordExists(table, id) {
      const read = await run("record lookup", (tx) =>
        tx.selectFrom(table).select("id").where("id", "=", id).executeTakeFirst(),
      );

      return read.ok ? { status: "ok", exists: read.value !== undefined } : { status: "error" };
    },

    async insertAutomationLog(row) {
      const saved = await run("log insert", (tx) =>
        tx
          .insertInto("automation_logs")
          .values(toRow(row))
          .returning("id")
          .executeTakeFirstOrThrow(),
      );

      return saved.ok ? { status: "created", id: saved.value.id } : { status: "error" };
    },
  };
}
