import "server-only";

import { sql, type SqlBool } from "kysely";

import type { Locale } from "@/lib/i18n/config";
import { toStringList } from "@/lib/content/structure";
import type { AdminFilters } from "@/lib/validation/admin";
import { TRANSLATION_LOCALE } from "@/lib/validation/admin-translations";
import { computeSourceFingerprint } from "@/server/admin/translation";
import { getDatabase } from "@/server/db";
import { attempt } from "@/server/db/attempt";
import { getReader } from "@/server/db/reader";
import type { AdminLogRow, ArticleRow, TranslationStatus } from "@/types/database";

import { readAdminHistory } from "./admin-history";

/**
 * Lectures de l'administration, avec la session courante : la RLS ne renvoie
 * les brouillons, analyses et journaux qu'à un administrateur. Les appelants
 * vérifient d'abord le rôle avec `requireAdmin()`. Seul l'article entier est lu
 * en `service_role` : `deep_analysis` n'est lisible par aucun compte.
 */

export const ADMIN_PAGE_SIZE = 20;

export type AdminArticleSummary = Pick<
  ArticleRow,
  "id" | "title" | "status" | "criticality" | "source_name" | "is_premium" | "created_at"
>;

export type AdminArticleListResult =
  | { status: "ok"; articles: AdminArticleSummary[]; total: number; totalPages: number }
  | { status: "unavailable" };

export async function listAdminArticles(filters: AdminFilters): Promise<AdminArticleListResult> {
  const reader = await getReader();

  if (!reader) {
    return { status: "unavailable" };
  }

  const read = await attempt("[admin] article list", () =>
    reader(async (tx) => {
      let query = tx.selectFrom("articles");

      if (filters.status !== "all") {
        query = query.where("status", "=", filters.status);
      }

      if (filters.criticality) {
        query = query.where("criticality", "=", filters.criticality);
      }

      if (filters.q) {
        query = query.where(
          sql<SqlBool>`search_vector @@ websearch_to_tsquery('simple', ${filters.q})`,
        );
      }

      const { total } = await query
        .select((eb) => eb.fn.countAll<number>().as("total"))
        .executeTakeFirstOrThrow();
      const articles = await query
        .select(["id", "title", "status", "criticality", "source_name", "is_premium", "created_at"])
        .orderBy("created_at", "desc")
        .orderBy("id")
        .limit(ADMIN_PAGE_SIZE)
        .offset((filters.page - 1) * ADMIN_PAGE_SIZE)
        .execute();

      return { total, articles };
    }),
  );

  return read.ok
    ? {
        status: "ok",
        ...read.value,
        totalPages: Math.max(1, Math.ceil(read.value.total / ADMIN_PAGE_SIZE)),
      }
    : { status: "unavailable" };
}

export type AdminCategory = { id: string; name: string };

export type AdminHistoryEntry = Pick<AdminLogRow, "id" | "action" | "created_at"> & {
  actorName: string | null;
  reason: string | null;
};

export type AdminArticleDetail = {
  article: ArticleRow;
  /** Traduction anglaise ; `isStale` : le français a changé depuis sa relecture. */
  translation: { status: TranslationStatus; isStale: boolean } | null;
  categories: AdminCategory[];
  selectedCategoryIds: string[];
  cveIds: string[];
  unknowns: string[];
  history: AdminHistoryEntry[];
};

export type AdminArticleResult =
  | { status: "ok"; detail: AdminArticleDetail }
  | { status: "not_found" }
  | { status: "unavailable" };

export async function getAdminArticle(id: string, locale: Locale): Promise<AdminArticleResult> {
  const reader = await getReader();
  const database = getDatabase();

  if (!reader || !database) {
    return { status: "unavailable" };
  }

  const read = await attempt("[admin] article read", async () => {
    const article = await database.asService((tx) =>
      tx.selectFrom("articles").selectAll().where("id", "=", id).executeTakeFirst(),
    );

    if (!article) {
      return null;
    }

    return reader(async (tx) => ({
      article,
      translation: await tx
        .selectFrom("article_translations")
        .select(["status", "source_fingerprint"])
        .where("article_id", "=", id)
        .where("locale", "=", TRANSLATION_LOCALE)
        .executeTakeFirst(),
      links: await tx
        .selectFrom("article_categories")
        .select("category_id")
        .where("article_id", "=", id)
        .execute(),
      categories: await tx
        .selectFrom("categories")
        .leftJoin("category_translations as t", (join) =>
          join.onRef("t.category_id", "=", "categories.id").on("t.locale", "=", locale),
        )
        .select(["categories.id", "categories.slug", "categories.is_active", "t.name"])
        .orderBy("categories.sort_order")
        .execute(),
      analysis: await tx
        .selectFrom("ai_analyses")
        .select("content")
        .where("article_id", "=", id)
        .where("status", "=", "completed")
        // Une traduction ne porte ni CVE ni inconnues.
        .where("level", "!=", "translation")
        .orderBy("created_at", "desc")
        .limit(1)
        .executeTakeFirst(),
      logs: await readAdminHistory(tx, "article", id),
    }));
  });

  if (!read.ok) {
    return { status: "unavailable" };
  }

  if (!read.value) {
    return { status: "not_found" };
  }

  const { article, translation, links, categories, analysis, logs } = read.value;
  const selectedCategoryIds = links.map(({ category_id }) => category_id);
  const output = analysis?.content?.output as { unknowns?: unknown } | undefined;

  return {
    status: "ok",
    detail: {
      article,
      translation: translation
        ? {
            status: translation.status,
            isStale: translation.source_fingerprint !== computeSourceFingerprint(article),
          }
        : null,
      // Une catégorie désactivée reste visible si l'article l'utilise déjà.
      categories: categories
        .filter((row) => row.is_active || selectedCategoryIds.includes(row.id))
        .map((row) => ({ id: row.id, name: row.name ?? row.slug })),
      selectedCategoryIds,
      cveIds: toStringList(analysis?.content?.cve_ids),
      unknowns: toStringList(output?.unknowns),
      history: logs.map(({ metadata, ...log }) => ({
        ...log,
        reason: typeof metadata.reason === "string" ? metadata.reason : null,
      })),
    },
  };
}
