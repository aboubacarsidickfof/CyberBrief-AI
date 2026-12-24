import "server-only";

import { sql, type SqlBool } from "kysely";

import { getDatabase, type Tx } from "@/server/db";
import { attempt } from "@/server/db/attempt";
import { toRow } from "@/server/db/json";

import type { AiAnalysisRepository } from "./analyze";
import { readMonthlyUsage } from "./usage";

/**
 * Dépôt de la couche IA (`service_role`).
 *
 * Aucun compte, même administrateur, n'écrit dans `ai_analyses`. L'empreinte de
 * cache est stockée dans `ai_analyses.content`.
 */
export function createAiAnalysisRepository(): AiAnalysisRepository | null {
  const database = getDatabase();

  if (!database) {
    return null;
  }

  const { asService } = database;

  /** Première ligne, ou `null` si elle n'existe pas ou n'a pas pu être lue. */
  async function find<T>(label: string, run: (tx: Tx) => Promise<T | undefined>) {
    const read = await attempt(`[ai] ${label}`, () => asService(run));
    return (read.ok && read.value) || null;
  }

  const succeeds = async (label: string, run: (tx: Tx) => Promise<unknown>) =>
    (await attempt(`[ai] ${label}`, () => asService(run))).ok;

  async function insert(label: string, run: (tx: Tx) => Promise<{ id: string }>) {
    const saved = await attempt(`[ai] ${label} insert`, () => asService(run));
    return saved.ok ? { id: saved.value.id } : { error: saved.message ?? "insertion impossible" };
  }

  return {
    async getMonthlySpendUsd(monthStartIso) {
      return (await readMonthlyUsage(asService, monthStartIso))?.totalUsd ?? null;
    },

    findCompletedAnalysisByFingerprint: (fingerprint) =>
      find("fingerprint lookup", (tx) =>
        tx
          .selectFrom("ai_analyses")
          .select(["id", "article_id", "content", "model", "prompt_version", "created_at"])
          .where("status", "=", "completed")
          .where(sql<SqlBool>`content ->> 'fingerprint' = ${fingerprint}`)
          .orderBy("created_at", "desc")
          .limit(1)
          .executeTakeFirst(),
      ),

    findArticleBySourceUrl: (sourceUrl) =>
      find("article lookup", (tx) =>
        tx
          .selectFrom("articles")
          .select(["id", "status"])
          .where("source_url", "=", sourceUrl)
          .limit(1)
          .executeTakeFirst(),
      ),

    async findCategoryIdBySlug(slug) {
      const row = await find("category lookup", (tx) =>
        tx
          .selectFrom("categories")
          .select("id")
          .where("slug", "=", slug)
          .where("is_active", "=", true)
          .executeTakeFirst(),
      );

      return row?.id ?? null;
    },

    async slugExists(slug) {
      const read = await attempt("[ai] slug lookup", () =>
        asService((tx) =>
          tx.selectFrom("articles").select("id").where("slug", "=", slug).executeTakeFirst(),
        ),
      );

      // En cas d'erreur de lecture, on suppose le slug occupé.
      return !read.ok || read.value !== undefined;
    },

    insertAnalysis: (row) =>
      insert("analysis", (tx) =>
        tx.insertInto("ai_analyses").values(toRow(row)).returning("id").executeTakeFirstOrThrow(),
      ),

    updateAnalysis: (id, patch) =>
      succeeds("analysis update", (tx) =>
        tx.updateTable("ai_analyses").set(patch).where("id", "=", id).execute(),
      ),

    insertArticle: (row) =>
      insert("article", (tx) =>
        tx.insertInto("articles").values(toRow(row)).returning("id").executeTakeFirstOrThrow(),
      ),

    addArticleCategory: (articleId, categoryId) =>
      succeeds("article category", (tx) =>
        tx
          .insertInto("article_categories")
          .values({ article_id: articleId, category_id: categoryId })
          .execute(),
      ),
  };
}
