import "server-only";

import type { AccountRouteKey } from "@/lib/auth/paths";
import type { Locale } from "@/lib/i18n/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { cardSelect, toArticleCard, type ArticleCard } from "./news";

/**
 * Favoris et historique du lecteur courant.
 *
 * La jointure `articles!inner`, soumise à la RLS, masque les articles
 * dépubliés ou devenus inaccessibles. Le filtre `user_id` est explicite : la
 * RLS laisse un administrateur lire les lignes des autres.
 */

export type ReadingListEntry = { article: ArticleCard; date: string };

export type ReadingListPage =
  | { status: "ok"; entries: ReadingListEntry[]; total: number; page: number; totalPages: number }
  | { status: "unavailable" };

type ReadingListQuery = {
  list: AccountRouteKey;
  userId: string;
  locale: Locale;
  page: number;
  limit: number;
};

type ReadingListRow = { date: string; articles: Parameters<typeof toArticleCard>[0] };

const SOURCES = {
  bookmarks: { table: "bookmarks", date: "created_at" },
  history: { table: "reading_history", date: "read_at" },
} as const;

/** Décalage au-delà de la dernière ligne (PostgREST). */
const RANGE_ERROR = "PGRST103";

export async function getReadingList(query: ReadingListQuery): Promise<ReadingListPage> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return { status: "unavailable" };
  }

  const { list, userId, locale, page, limit } = query;
  const source = SOURCES[list];
  const start = (page - 1) * limit;
  const { data, error, count } = await supabase
    .from(source.table)
    .select(`date:${source.date}, articles!inner ( ${cardSelect(false)} )`, { count: "exact" })
    .eq("user_id", userId)
    .eq("articles.status", "published")
    .order(source.date, { ascending: false })
    .order("article_id", { ascending: true })
    .range(start, start + limit - 1);

  // Page vidée par un retrait ou un effacement : retour au début de la liste.
  if (page > 1 && (error?.code === RANGE_ERROR || data?.length === 0)) {
    return getReadingList({ ...query, page: 1 });
  }

  if (error) {
    console.error("[account] reading list query failed", { list, code: error.code });
    return { status: "unavailable" };
  }

  const entries = (data as unknown as ReadingListRow[]).flatMap((row) => {
    const article = toArticleCard(row.articles, locale);
    return article ? [{ article, date: row.date }] : [];
  });
  const total = count ?? entries.length;

  return { status: "ok", entries, total, page, totalPages: Math.ceil(total / limit) };
}

/** En cas d'erreur, l'article est présenté comme non enregistré : l'ajout est sans effet double. */
export async function isBookmarked(userId: string, articleId: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return false;
  }

  const { data, error } = await supabase
    .from("bookmarks")
    .select("article_id")
    .eq("user_id", userId)
    .eq("article_id", articleId)
    .maybeSingle();

  if (error) {
    console.error("[account] bookmark query failed", { code: error.code });
  }

  return Boolean(data);
}
