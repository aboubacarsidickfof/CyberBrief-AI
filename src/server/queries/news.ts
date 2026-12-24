import "server-only";

import { sql, type ExpressionBuilder, type Selection, type SqlBool } from "kysely";
import { jsonArrayFrom, jsonObjectFrom } from "kysely/helpers/postgres";

import type { Locale } from "@/lib/i18n/config";
import { ARTICLE_BASE_LOCALE, resolveContentLanguage } from "@/lib/content/language";
import {
  estimateReadingMinutes,
  safeHttpsUrl,
  toGlossary,
  toStringList,
  toLinkList,
  type GlossaryEntry,
  type LinkItem,
} from "@/lib/content/structure";
import { getDatabase, type Tx } from "@/server/db";
import { attempt } from "@/server/db/attempt";
import { getReader } from "@/server/db/reader";
import type { Schema } from "@/server/db/schema";
import type { CriticalityLevel } from "@/types/database";

/**
 * Requêtes du centre d'actualités.
 *
 * Toutes les lectures passent par la session de la requête : la RLS s'applique selon le rôle réel (anonyme, free, pro,
 * business, admin). Les requêtes filtrent en plus explicitement
 * `status = 'published'` pour qu'un administrateur ne voie jamais de
 * brouillon sur les pages publiques.
 *
 * L'analyse approfondie n'est lisible par aucun client : elle est lue avec
 * `service_role`, une fois l'article rendu visible par la RLS, et n'est
 * renvoyée que si `includeDeepAnalysis` est vrai (rôles Pro, Business, Admin).
 */

export type ArticleCategory = {
  slug: string;
  name: string;
  icon: string | null;
};

export type ArticleCard = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  criticality: CriticalityLevel | null;
  isFeatured: boolean;
  isPremium: boolean;
  publishedAt: string | null;
  originalLocale: string;
  contentLocale: string;
  isFallback: boolean;
  imageUrl: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  categories: ArticleCategory[];
};

export type ArticleListParams = {
  locale: Locale;
  q?: string;
  category?: string;
  /** Articles rattachés à au moins une de ces catégories. */
  categoryIds?: string[];
  criticality?: CriticalityLevel;
  sort?: "recent" | "oldest";
  from?: string;
  to?: string;
  page: number;
  limit: number;
};

export type ArticleListResult =
  | {
      status: "ok";
      articles: ArticleCard[];
      total: number;
      page: number;
      pageSize: number;
      totalPages: number;
    }
  | { status: "unavailable" };

export type ArticleDetail = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  criticality: CriticalityLevel | null;
  isFeatured: boolean;
  isPremium: boolean;
  publishedAt: string | null;
  updatedAt: string | null;
  originalLocale: string;
  contentLocale: string;
  isFallback: boolean;
  availableLocales: Locale[];
  imageUrl: string | null;
  imageCredit: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  categories: ArticleCategory[];
  technicalAnalysis: string | null;
  deepAnalysis: string | null;
  deepAnalysisLocked: boolean;
  confirmedFacts: string[];
  hypotheses: string[];
  potentialImpacts: string[];
  affectedAudiences: string[];
  defensiveRecommendations: string[];
  glossary: GlossaryEntry[];
  references: LinkItem[];
  readingMinutes: number | null;
};

export type ArticleDetailResult =
  { status: "ok"; article: ArticleDetail } | { status: "not_found" } | { status: "unavailable" };

// -----------------------------------------------------------------------------
// Sélections et normalisation
// -----------------------------------------------------------------------------

type FromArticles = ExpressionBuilder<Schema, "articles">;

/** Colonnes d'une carte d'article, aussi utilisées dans les listes du lecteur. */
export function cardFields(eb: FromArticles) {
  return [
    "articles.id",
    "articles.slug",
    "articles.title",
    "articles.summary",
    "articles.criticality",
    "articles.is_featured",
    "articles.is_premium",
    "articles.published_at",
    "articles.original_locale",
    "articles.image_url",
    "articles.source_url",
    "articles.source_name",
    jsonArrayFrom(
      eb
        .selectFrom("article_translations as t")
        .select(["t.locale", "t.title", "t.summary"])
        .whereRef("t.article_id", "=", "articles.id")
        .where("t.status", "=", "published"),
    ).as("translations"),
    jsonArrayFrom(
      eb
        .selectFrom("article_categories as link")
        .innerJoin("categories as c", "c.id", "link.category_id")
        .select((category) => [
          "c.slug",
          "c.icon",
          jsonArrayFrom(
            category
              .selectFrom("category_translations as ct")
              .select(["ct.locale", "ct.name"])
              .whereRef("ct.category_id", "=", "c.id")
              .orderBy("ct.locale"),
          ).as("names"),
        ])
        .whereRef("link.article_id", "=", "articles.id")
        .orderBy("c.sort_order")
        .orderBy("c.slug"),
    ).as("categories"),
    jsonObjectFrom(
      eb
        .selectFrom("sources as s")
        .select(["s.name", "s.url"])
        .whereRef("s.id", "=", "articles.source_id"),
    ).as("source"),
  ] as const;
}

export type ArticleCardRow = Selection<Schema, "articles", ReturnType<typeof cardFields>[number]>;

function detailFields(eb: FromArticles) {
  return [
    "articles.updated_at",
    "articles.image_credit",
    "articles.technical_analysis",
    "articles.potential_impacts",
    "articles.affected_audiences",
    "articles.defensive_recommendations",
    "articles.confirmed_facts",
    "articles.hypotheses",
    "articles.reference_links",
    "articles.glossary",
    jsonArrayFrom(
      eb
        .selectFrom("article_translations as full")
        .select([
          "full.locale",
          "full.technical_analysis",
          "full.potential_impacts",
          "full.affected_audiences",
          "full.defensive_recommendations",
          "full.confirmed_facts",
          "full.hypotheses",
          "full.glossary",
        ])
        .whereRef("full.article_id", "=", "articles.id")
        .where("full.status", "=", "published"),
    ).as("details"),
  ] as const;
}

type ArticleDetailRow = ArticleCardRow &
  Selection<Schema, "articles", ReturnType<typeof detailFields>[number]>;

/** Texte utile, ou `null` s'il est vide. */
const textOrNull = (value: string | null | undefined): string | null =>
  value?.trim() ? value : null;

export function toArticleCard(row: ArticleCardRow, locale: Locale): ArticleCard {
  const translation = row.translations.find((entry) => entry.locale === locale);

  return {
    id: row.id,
    slug: row.slug,
    title: textOrNull(translation?.title) ?? row.title,
    summary: textOrNull(translation ? translation.summary : row.summary),
    criticality: row.criticality,
    isFeatured: row.is_featured,
    isPremium: row.is_premium,
    publishedAt: row.published_at,
    originalLocale: row.original_locale,
    ...resolveContentLanguage(locale, translation !== undefined),
    imageUrl: safeHttpsUrl(row.image_url),
    sourceName: row.source?.name ?? row.source_name,
    sourceUrl: safeHttpsUrl(row.source_url) ?? safeHttpsUrl(row.source?.url),
    categories: row.categories.map(({ slug, icon, names }) => ({
      slug,
      icon,
      name: (names.find((entry) => entry.locale === locale) ?? names[0])?.name ?? slug,
    })),
  };
}

/** À n'appeler que pour un article déjà renvoyé par la RLS au lecteur courant. */
async function readDeepAnalysis(articleId: string, locale: Locale): Promise<string | null> {
  const database = getDatabase();
  const read = await attempt("[news] deep analysis read", async () =>
    database?.asService((tx) =>
      tx
        .selectFrom("articles")
        .leftJoin("article_translations as t", (join) =>
          join
            .onRef("t.article_id", "=", "articles.id")
            .on("t.locale", "=", locale)
            .on("t.status", "=", "published"),
        )
        .select((eb) => eb.fn.coalesce("t.deep_analysis", "articles.deep_analysis").as("text"))
        .where("articles.id", "=", articleId)
        .executeTakeFirst(),
    ),
  );

  return read.ok ? textOrNull(read.value?.text) : null;
}

function toArticleDetail(
  row: ArticleDetailRow,
  rawDeepAnalysis: string | null,
  locale: Locale,
  includeDeepAnalysis: boolean,
): ArticleDetail {
  const card = toArticleCard(row, locale);
  const text = row.details.find((entry) => entry.locale === locale) ?? row;
  const technicalAnalysis = textOrNull(text.technical_analysis ?? row.technical_analysis);
  const locales = new Set<string>([
    ARTICLE_BASE_LOCALE,
    ...row.details.map((entry) => entry.locale),
  ]);
  const deepAnalysis = includeDeepAnalysis ? rawDeepAnalysis : null;

  return {
    ...card,
    updatedAt: row.published_at && row.updated_at !== row.published_at ? row.updated_at : null,
    availableLocales: (["fr", "en"] as const).filter((code) => locales.has(code)),
    imageCredit: row.image_credit?.trim() || null,
    technicalAnalysis,
    deepAnalysis,
    deepAnalysisLocked: rawDeepAnalysis !== null && !includeDeepAnalysis,
    confirmedFacts: toStringList(text.confirmed_facts),
    hypotheses: toStringList(text.hypotheses),
    potentialImpacts: toStringList(text.potential_impacts),
    affectedAudiences: toStringList(text.affected_audiences),
    defensiveRecommendations: toStringList(text.defensive_recommendations),
    glossary: toGlossary(text.glossary),
    references: toLinkList(row.reference_links),
    readingMinutes: estimateReadingMinutes([
      card.title,
      card.summary,
      technicalAnalysis,
      deepAnalysis,
    ]),
  };
}

// -----------------------------------------------------------------------------
// Listes et fiche article
// -----------------------------------------------------------------------------

/** Les jokers SQL saisis par le lecteur sont des caractères ordinaires. */
const escapeLike = (value: string) => value.replace(/[\\%_]/g, (character) => `\\${character}`);

/**
 * Recherche dans le texte de l'article (`search_vector`) et dans les
 * traductions publiées de la langue demandée, qu'il n'indexe pas.
 */
function matchingArticleIds(tx: Tx, q: string, locale: Locale) {
  const pattern = `%${escapeLike(q)}%`;

  return tx
    .selectFrom("articles as found")
    .select("found.id")
    .where(sql<SqlBool>`found.search_vector @@ websearch_to_tsquery('simple', ${q})`)
    .union(
      tx
        .selectFrom("article_translations as found_text")
        .select("found_text.article_id as id")
        .where("found_text.locale", "=", locale)
        .where("found_text.status", "=", "published")
        .where((eb) =>
          eb.or([
            eb("found_text.title", "ilike", pattern),
            eb("found_text.summary", "ilike", pattern),
          ]),
        ),
    );
}

function filterArticles(tx: Tx, params: Omit<ArticleListParams, "page" | "limit" | "sort">) {
  let query = tx.selectFrom("articles").where("articles.status", "=", "published");
  const { q, categoryIds, category } = params;

  if (q) {
    query = query.where("articles.id", "in", matchingArticleIds(tx, q, params.locale));
  }

  if (categoryIds) {
    query = query.where((eb) =>
      eb.exists(
        eb
          .selectFrom("article_categories as link")
          .select("link.article_id")
          .whereRef("link.article_id", "=", "articles.id")
          .where(sql<SqlBool>`link.category_id = any(${categoryIds}::uuid[])`),
      ),
    );
  }

  if (category) {
    query = query.where((eb) =>
      eb.exists(
        eb
          .selectFrom("article_categories as link")
          .innerJoin("categories as c", "c.id", "link.category_id")
          .select("link.article_id")
          .whereRef("link.article_id", "=", "articles.id")
          .where("c.slug", "=", category),
      ),
    );
  }

  if (params.criticality) {
    query = query.where("articles.criticality", "=", params.criticality);
  }

  if (params.from) {
    query = query.where("articles.published_at", ">=", params.from);
  }

  if (params.to) {
    query = query.where("articles.published_at", "<=", params.to);
  }

  return query;
}

/** Liste paginée d'articles publiés, filtrée par la RLS selon le rôle courant. */
export async function getArticleList(params: ArticleListParams): Promise<ArticleListResult> {
  const reader = await getReader();

  if (!reader) {
    return { status: "unavailable" };
  }

  const page = Math.max(1, params.page);
  const limit = Math.max(1, Math.min(50, params.limit));
  const read = await attempt("[news] article list query", () =>
    reader(async (tx) => {
      const articles = filterArticles(tx, params);
      const { total } = await articles
        .select((eb) => eb.fn.countAll<number>().as("total"))
        .executeTakeFirstOrThrow();
      const rows = await articles
        .select(cardFields)
        .orderBy("articles.published_at", (order) =>
          (params.sort === "oldest" ? order.asc() : order.desc()).nullsLast(),
        )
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

  return {
    status: "ok",
    articles: rows.map((row) => toArticleCard(row, params.locale)),
    total,
    page,
    pageSize: limit,
    totalPages: Math.ceil(total / limit),
  };
}

/** Derniers articles publiés (accueil). */
export async function getLatestArticles(
  locale: Locale,
  limit = 3,
): Promise<{ status: "ok"; articles: ArticleCard[] } | { status: "unavailable" }> {
  const result = await getArticleList({ locale, page: 1, limit });

  return result.status === "ok" ? { status: "ok", articles: result.articles } : result;
}

/** Articles publiés de la même catégorie, hors article courant. */
export async function getRelatedArticles(params: {
  locale: Locale;
  categorySlug: string;
  excludeId: string;
  limit?: number;
}): Promise<{ status: "ok"; articles: ArticleCard[] } | { status: "unavailable" }> {
  const reader = await getReader();

  if (!reader) {
    return { status: "unavailable" };
  }

  const read = await attempt("[news] related articles query", () =>
    reader((tx) =>
      filterArticles(tx, { locale: params.locale, category: params.categorySlug })
        .where("articles.id", "!=", params.excludeId)
        .select(cardFields)
        .orderBy("articles.published_at", (order) => order.desc().nullsLast())
        .orderBy("articles.id")
        .limit(Math.max(1, Math.min(6, params.limit ?? 3)))
        .execute(),
    ),
  );

  return read.ok
    ? { status: "ok", articles: read.value.map((row) => toArticleCard(row, params.locale)) }
    : { status: "unavailable" };
}

/**
 * Fiche article publiée par slug, localisée dans `locale`.
 * L'analyse approfondie n'est incluse que si `includeDeepAnalysis` est vrai.
 */
export async function getArticleBySlug(params: {
  slug: string;
  locale: Locale;
  includeDeepAnalysis: boolean;
}): Promise<ArticleDetailResult> {
  const reader = await getReader();

  if (!reader) {
    return { status: "unavailable" };
  }

  const read = await attempt("[news] article detail query", () =>
    reader((tx) =>
      tx
        .selectFrom("articles")
        .select(cardFields)
        .select(detailFields)
        .where("articles.slug", "=", params.slug)
        .where("articles.status", "=", "published")
        .executeTakeFirst(),
    ),
  );

  if (!read.ok) {
    return { status: "unavailable" };
  }

  if (!read.value) {
    return { status: "not_found" };
  }

  return {
    status: "ok",
    article: toArticleDetail(
      read.value,
      await readDeepAnalysis(read.value.id, params.locale),
      params.locale,
      params.includeDeepAnalysis,
    ),
  };
}
