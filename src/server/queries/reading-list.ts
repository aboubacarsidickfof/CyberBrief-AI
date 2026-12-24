import "server-only";

import type { ReadingListKey } from "@/lib/auth/paths";
import type { Locale } from "@/lib/i18n/config";
import { attempt } from "@/server/db/attempt";
import { getReader } from "@/server/db/reader";

import { cardFields, toArticleCard, type ArticleCard } from "./news";

/**
 * Favoris et historique du lecteur courant.
 *
 * La jointure avec `articles`, soumise à la RLS, masque les articles
 * dépubliés ou devenus inaccessibles. Le filtre `user_id` est explicite : la
 * RLS laisse un administrateur lire les lignes des autres.
 */

export type ReadingListEntry = { article: ArticleCard; date: string };

export type ReadingListPage =
  | { status: "ok"; entries: ReadingListEntry[]; total: number; page: number; totalPages: number }
  | { status: "unavailable" };

type ReadingListQuery = {
  list: ReadingListKey;
  userId: string;
  locale: Locale;
  page: number;
  limit: number;
};

export async function getReadingList(query: ReadingListQuery): Promise<ReadingListPage> {
  const reader = await getReader();

  if (!reader) {
    return { status: "unavailable" };
  }

  const { list, userId, locale, page, limit } = query;
  const read = await attempt(`[account] reading list query (${list})`, () =>
    reader(async (tx) => {
      const entries = tx
        .selectFrom("articles")
        .innerJoin(
          (eb) =>
            list === "bookmarks"
              ? eb
                  .selectFrom("bookmarks")
                  .select(["article_id", "created_at as date"])
                  .where("user_id", "=", userId)
                  .as("entry")
              : eb
                  .selectFrom("reading_history")
                  .select(["article_id", "read_at as date"])
                  .where("user_id", "=", userId)
                  .as("entry"),
          (join) => join.onRef("entry.article_id", "=", "articles.id"),
        )
        .where("articles.status", "=", "published");
      const { total } = await entries
        .select((eb) => eb.fn.countAll<number>().as("total"))
        .executeTakeFirstOrThrow();
      const rows = await entries
        .select(cardFields)
        .select("entry.date")
        .orderBy("entry.date", "desc")
        .orderBy("articles.id")
        .limit(limit)
        .offset((page - 1) * limit)
        .execute();

      return { total, rows };
    }),
  );

  if (!read.ok) {
    return { status: "unavailable" };
  }

  const { total, rows } = read.value;

  // Page vidée par un retrait ou un effacement : retour au début de la liste.
  if (page > 1 && rows.length === 0) {
    return getReadingList({ ...query, page: 1 });
  }

  return {
    status: "ok",
    entries: rows.map((row) => ({ article: toArticleCard(row, locale), date: row.date })),
    total,
    page,
    totalPages: Math.ceil(total / limit),
  };
}

/** En cas d'erreur, l'article est présenté comme non enregistré : l'ajout est sans effet double. */
export async function isBookmarked(userId: string, articleId: string): Promise<boolean> {
  const reader = await getReader();

  if (!reader) {
    return false;
  }

  const read = await attempt("[account] bookmark query", () =>
    reader((tx) =>
      tx
        .selectFrom("bookmarks")
        .select("article_id")
        .where("user_id", "=", userId)
        .where("article_id", "=", articleId)
        .executeTakeFirst(),
    ),
  );

  return read.ok && read.value !== undefined;
}
