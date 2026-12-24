import "server-only";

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
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { CriticalityLevel, Database } from "@/types/database";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Requêtes du centre d'actualités.
 *
 * Toutes les lectures passent par le client Supabase lié aux cookies de la
 * requête : la RLS s'applique selon le rôle réel (anonyme, free, pro,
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
// Formes de lignes renvoyées par PostgREST (relations imbriquées)
// -----------------------------------------------------------------------------

type SourceJoinRow = {
  name?: unknown;
  slug?: unknown;
  url?: unknown;
} | null;

type ArticleCardRow = {
  id?: unknown;
  slug?: unknown;
  title?: unknown;
  summary?: unknown;
  criticality?: unknown;
  is_featured?: unknown;
  is_premium?: unknown;
  published_at?: unknown;
  original_locale?: unknown;
  image_url?: unknown;
  source_url?: unknown;
  source_name?: unknown;
  article_translations?: unknown;
  article_categories?: unknown;
  sources?: unknown;
};

type ArticleDetailTranslationRow = {
  locale?: unknown;
  title?: unknown;
  summary?: unknown;
  technical_analysis?: unknown;
  potential_impacts?: unknown;
  affected_audiences?: unknown;
  defensive_recommendations?: unknown;
  confirmed_facts?: unknown;
  hypotheses?: unknown;
  glossary?: unknown;
  status?: unknown;
};

type ArticleDetailRow = {
  id?: unknown;
  slug?: unknown;
  title?: unknown;
  summary?: unknown;
  criticality?: unknown;
  is_featured?: unknown;
  is_premium?: unknown;
  published_at?: unknown;
  updated_at?: unknown;
  original_locale?: unknown;
  image_url?: unknown;
  image_credit?: unknown;
  source_url?: unknown;
  source_name?: unknown;
  technical_analysis?: unknown;
  potential_impacts?: unknown;
  affected_audiences?: unknown;
  defensive_recommendations?: unknown;
  confirmed_facts?: unknown;
  hypotheses?: unknown;
  reference_links?: unknown;
  glossary?: unknown;
  article_translations?: unknown;
  article_categories?: unknown;
  sources?: unknown;
};

// -----------------------------------------------------------------------------
// Sélections et normalisation
// -----------------------------------------------------------------------------

/** Colonnes d'une carte d'article, aussi imbriquées dans les listes du lecteur. */
export function cardSelect(innerCategory: boolean): string {
  // PostgREST n'écarte un article que si la jointure est imposée à chaque
  // niveau : sans `categories!inner`, le filtre par catégorie serait sans effet.
  const join = innerCategory ? "!inner" : "";

  return `
    id, slug, title, summary, criticality, is_featured, is_premium, published_at,
    original_locale, image_url, source_url, source_name,
    article_translations ( locale, title, summary, status ),
    article_categories${join} ( categories${join} ( slug, icon, category_translations ( locale, name ) ) ),
    sources ( name, slug, url )
  `;
}

const ARTICLE_DETAIL_SELECT = `
  id, slug, title, summary, criticality, is_featured, is_premium, published_at, updated_at,
  original_locale, image_url, image_credit, source_url, source_name,
  technical_analysis, potential_impacts, affected_audiences,
  defensive_recommendations, confirmed_facts, hypotheses, reference_links, glossary,
  article_translations ( locale, title, summary, technical_analysis,
    potential_impacts, affected_audiences, defensive_recommendations, confirmed_facts,
    hypotheses, glossary, status ),
  article_categories ( categories ( slug, icon, category_translations ( locale, name ) ) ),
  sources ( name, slug, url )
`;

const SEARCH_SOURCE_LIMIT = 60;
const SEARCH_TOTAL_LIMIT = 120;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asBoolean(value: unknown): boolean {
  return value === true;
}

function asRecordArray(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((entry) => asRecord(entry))
    .filter((entry): entry is Record<string, unknown> => entry !== null);
}

function asCriticality(value: unknown): CriticalityLevel | null {
  return value === "low" || value === "medium" || value === "high" || value === "critical"
    ? value
    : null;
}

function pickPublishedTranslation(
  translationsValue: unknown,
  locale: Locale,
): { locale: string; title: string | null; summary: string | null } | null {
  const translations = asRecordArray(translationsValue);

  for (const translation of translations) {
    if (translation.locale === locale && translation.status === "published") {
      return {
        locale,
        title: asString(translation.title),
        summary: asString(translation.summary),
      };
    }
  }

  return null;
}

function normalizeCategories(value: unknown, locale: Locale): ArticleCategory[] {
  const seen = new Set<string>();
  const categories: ArticleCategory[] = [];

  for (const join of asRecordArray(value)) {
    const category = asRecord(join.categories);

    if (!category) {
      continue;
    }

    const slug = asString(category.slug);

    if (!slug || seen.has(slug)) {
      continue;
    }

    seen.add(slug);

    const translations = asRecordArray(category.category_translations);
    const translated =
      translations.find((entry) => entry.locale === locale) ?? translations[0] ?? null;
    const name = asString(translated?.name) ?? slug;

    categories.push({
      slug,
      name,
      icon: asString(category.icon),
    });
  }

  return categories;
}

export function toArticleCard(row: ArticleCardRow, locale: Locale): ArticleCard | null {
  const id = asString(row.id);
  const slug = asString(row.slug);
  const baseTitle = asString(row.title);

  if (!id || !slug || !baseTitle) {
    return null;
  }

  const translation = pickPublishedTranslation(row.article_translations, locale);
  const originalLocale = asString(row.original_locale) ?? locale;
  const title = translation?.title?.trim() ? translation.title : baseTitle;
  const summary = translation ? translation.summary : (asString(row.summary) ?? null);
  const source = asRecord(row.sources) as SourceJoinRow;

  return {
    id,
    slug,
    title,
    summary: summary && summary.trim() ? summary : null,
    criticality: asCriticality(row.criticality),
    isFeatured: asBoolean(row.is_featured),
    isPremium: asBoolean(row.is_premium),
    publishedAt: asString(row.published_at),
    originalLocale,
    ...resolveContentLanguage(locale, translation !== null),
    imageUrl: safeHttpsUrl(row.image_url),
    sourceName: asString(source?.name) ?? asString(row.source_name),
    sourceUrl: safeHttpsUrl(row.source_url) ?? safeHttpsUrl(source?.url),
    categories: normalizeCategories(row.article_categories, locale),
  };
}

/** À n'appeler que pour un article déjà renvoyé par la RLS au lecteur courant. */
async function readDeepAnalysis(articleId: string, locale: Locale): Promise<string | null> {
  const trusted = createSupabaseAdminClient();

  if (!trusted) {
    console.error("[news] deep analysis unavailable", { code: "not_configured" });
    return null;
  }

  const [article, translation] = await Promise.all([
    trusted.from("articles").select("deep_analysis").eq("id", articleId).maybeSingle(),
    trusted
      .from("article_translations")
      .select("deep_analysis")
      .eq("article_id", articleId)
      .eq("locale", locale)
      .eq("status", "published")
      .maybeSingle(),
  ]);
  const error = article.error ?? translation.error;

  if (error) {
    console.error("[news] deep analysis read failed", { code: error.code });
    return null;
  }

  return translation.data?.deep_analysis ?? article.data?.deep_analysis ?? null;
}

function toArticleDetail(
  row: ArticleDetailRow,
  rawDeepAnalysis: string | null,
  locale: Locale,
  includeDeepAnalysis: boolean,
): ArticleDetail | null {
  const id = asString(row.id);
  const slug = asString(row.slug);
  const baseTitle = asString(row.title);

  if (!id || !slug || !baseTitle) {
    return null;
  }

  const originalLocale = asString(row.original_locale) ?? locale;
  const translations = asRecordArray(row.article_translations) as ArticleDetailTranslationRow[];
  const publishedTranslations = translations.filter(
    (entry) => entry.status === "published" && typeof entry.locale === "string",
  );
  const translation = publishedTranslations.find((entry) => entry.locale === locale) ?? null;

  const pickLocalized = (key: keyof ArticleDetailTranslationRow): string | null => {
    if (translation && typeof translation[key] === "string") {
      return translation[key] as string;
    }

    return asString(row[key as keyof ArticleDetailRow]);
  };

  const title = (translation ? asString(translation.title) : null)?.trim()
    ? (asString(translation?.title) as string)
    : baseTitle;
  const summary = translation ? asString(translation.summary) : asString(row.summary);
  const technicalAnalysis = pickLocalized("technical_analysis");
  const hasDeepAnalysis = Boolean(rawDeepAnalysis && rawDeepAnalysis.trim());
  const deepAnalysis = includeDeepAnalysis && hasDeepAnalysis ? rawDeepAnalysis : null;

  const localizedList = (
    key:
      | "potential_impacts"
      | "affected_audiences"
      | "defensive_recommendations"
      | "confirmed_facts"
      | "hypotheses",
  ) => {
    if (translation && translation[key] !== undefined && translation[key] !== null) {
      return toStringList(translation[key]);
    }

    return toStringList(row[key]);
  };

  const glossarySource =
    translation && translation.glossary !== undefined ? translation.glossary : row.glossary;

  const source = asRecord(row.sources) as SourceJoinRow;
  const publishedAt = asString(row.published_at);
  const updatedAt = asString(row.updated_at);

  const localeSet = new Set<string>([ARTICLE_BASE_LOCALE]);

  for (const entry of publishedTranslations) {
    if (typeof entry.locale === "string") {
      localeSet.add(entry.locale);
    }
  }

  const availableLocales = (["fr", "en"] as const).filter((code) => localeSet.has(code));

  return {
    id,
    slug,
    title,
    summary: summary && summary.trim() ? summary : null,
    criticality: asCriticality(row.criticality),
    isFeatured: asBoolean(row.is_featured),
    isPremium: asBoolean(row.is_premium),
    publishedAt,
    updatedAt: updatedAt && publishedAt && updatedAt !== publishedAt ? updatedAt : null,
    originalLocale,
    ...resolveContentLanguage(locale, translation !== null),
    availableLocales: availableLocales.length > 0 ? [...availableLocales] : [locale],
    imageUrl: safeHttpsUrl(row.image_url),
    imageCredit: asString(row.image_credit)?.trim() || null,
    sourceName: asString(source?.name) ?? asString(row.source_name),
    sourceUrl: safeHttpsUrl(row.source_url) ?? safeHttpsUrl(source?.url),
    categories: normalizeCategories(row.article_categories, locale),
    technicalAnalysis: technicalAnalysis?.trim() ? technicalAnalysis : null,
    deepAnalysis: deepAnalysis?.trim() ? deepAnalysis : null,
    deepAnalysisLocked: hasDeepAnalysis && !includeDeepAnalysis,
    confirmedFacts: localizedList("confirmed_facts"),
    hypotheses: localizedList("hypotheses"),
    potentialImpacts: localizedList("potential_impacts"),
    affectedAudiences: localizedList("affected_audiences"),
    defensiveRecommendations: localizedList("defensive_recommendations"),
    glossary: toGlossary(glossarySource),
    references: toLinkList(row.reference_links),
    readingMinutes: estimateReadingMinutes([
      title,
      summary,
      technicalAnalysis,
      includeDeepAnalysis ? rawDeepAnalysis : null,
    ]),
  };
}

// -----------------------------------------------------------------------------
// Recherche
// -----------------------------------------------------------------------------

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_*]/g, (character) => `\\${character}`);
}

type SearchScope = {
  locale: Locale;
  q: string;
  category?: string;
  criticality?: CriticalityLevel;
  from?: string;
  to?: string;
};

/**
 * Collecte les identifiants d'articles correspondant à la recherche :
 * 1. plein texte sur `search_vector` (colonnes de l'article, config `simple`) ;
 * 2. correspondances dans les traductions publiées de la langue demandée
 *    (titre ou résumé), que `search_vector` n'indexe pas.
 *
 * La liste est plafonnée (SEARCH_SOURCE_LIMIT par source, SEARCH_TOTAL_LIMIT
 * au total) afin de borner la taille des URL PostgREST. Retourne `null` en
 * cas d'erreur de requête.
 */
async function findSearchCandidateIds(
  supabase: SupabaseClient<Database>,
  scope: SearchScope,
): Promise<string[] | null> {
  const idSelect = scope.category
    ? "id, article_categories!inner ( categories!inner ( slug ) )"
    : "id";

  let baseQuery = supabase
    .from("articles")
    .select(idSelect)
    .eq("status", "published")
    .textSearch("search_vector", scope.q, { type: "websearch", config: "simple" });

  if (scope.category) {
    baseQuery = baseQuery.eq("article_categories.categories.slug", scope.category);
  }

  if (scope.criticality) {
    baseQuery = baseQuery.eq("criticality", scope.criticality);
  }

  if (scope.from) {
    baseQuery = baseQuery.gte("published_at", scope.from);
  }

  if (scope.to) {
    baseQuery = baseQuery.lte("published_at", scope.to);
  }

  const pattern = `*${escapeLikePattern(scope.q)}*`;

  const [baseResult, titleResult, summaryResult] = await Promise.all([
    baseQuery
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("id", { ascending: true })
      .limit(SEARCH_SOURCE_LIMIT),
    supabase
      .from("article_translations")
      .select("article_id")
      .eq("locale", scope.locale)
      .eq("status", "published")
      .ilike("title", pattern)
      .limit(SEARCH_SOURCE_LIMIT),
    supabase
      .from("article_translations")
      .select("article_id")
      .eq("locale", scope.locale)
      .eq("status", "published")
      .ilike("summary", pattern)
      .limit(SEARCH_SOURCE_LIMIT),
  ]);

  if (baseResult.error || titleResult.error || summaryResult.error) {
    console.error("[news] search candidate query failed", {
      code: baseResult.error?.code ?? titleResult.error?.code ?? summaryResult.error?.code,
    });
    return null;
  }

  const ids = new Set<string>();

  for (const row of asRecordArray(baseResult.data)) {
    const id = asString(row.id);

    if (id) {
      ids.add(id);
    }
  }

  const translationIds = new Set<string>();

  for (const row of [...asRecordArray(titleResult.data), ...asRecordArray(summaryResult.data)]) {
    const id = asString(row.article_id);

    if (id && UUID_PATTERN.test(id)) {
      translationIds.add(id);
    }
  }

  if (translationIds.size > 0) {
    let translationQuery = supabase
      .from("articles")
      .select(idSelect)
      .eq("status", "published")
      .in("id", [...translationIds]);

    if (scope.category) {
      translationQuery = translationQuery.eq("article_categories.categories.slug", scope.category);
    }

    if (scope.criticality) {
      translationQuery = translationQuery.eq("criticality", scope.criticality);
    }

    if (scope.from) {
      translationQuery = translationQuery.gte("published_at", scope.from);
    }

    if (scope.to) {
      translationQuery = translationQuery.lte("published_at", scope.to);
    }

    const translationResult = await translationQuery
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("id", { ascending: true })
      .limit(SEARCH_SOURCE_LIMIT);

    if (translationResult.error) {
      console.error("[news] search translation filter failed", {
        code: translationResult.error.code,
      });
      return null;
    }

    for (const row of asRecordArray(translationResult.data)) {
      const id = asString(row.id);

      if (id) {
        ids.add(id);
      }
    }
  }

  return [...ids].slice(0, SEARCH_TOTAL_LIMIT);
}

// -----------------------------------------------------------------------------
// Listes et fiche article
// -----------------------------------------------------------------------------

const EMPTY_LIST_META = { total: 0, totalPages: 0 } as const;

/** Liste paginée d'articles publiés, filtrée par la RLS selon le rôle courant. */
export async function getArticleList(params: ArticleListParams): Promise<ArticleListResult> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return { status: "unavailable" };
  }

  const page = Math.max(1, params.page);
  const limit = Math.max(1, Math.min(50, params.limit));

  try {
    let searchIds: string[] | null = null;

    if (params.q) {
      searchIds = await findSearchCandidateIds(supabase, {
        locale: params.locale,
        q: params.q,
        ...(params.category ? { category: params.category } : {}),
        ...(params.criticality ? { criticality: params.criticality } : {}),
        ...(params.from ? { from: params.from } : {}),
        ...(params.to ? { to: params.to } : {}),
      });

      if (searchIds === null) {
        return { status: "unavailable" };
      }

      if (searchIds.length === 0) {
        return {
          status: "ok",
          articles: [],
          ...EMPTY_LIST_META,
          page,
          pageSize: limit,
        };
      }
    }

    let query = supabase
      .from("articles")
      .select(cardSelect(Boolean(params.category || params.categoryIds)), { count: "exact" })
      .eq("status", "published");

    if (searchIds) {
      query = query.in("id", searchIds);
    }

    if (params.categoryIds) {
      query = query.in("article_categories.category_id", params.categoryIds);
    }

    if (params.category) {
      query = query.eq("article_categories.categories.slug", params.category);
    }

    if (params.criticality) {
      query = query.eq("criticality", params.criticality);
    }

    if (params.from) {
      query = query.gte("published_at", params.from);
    }

    if (params.to) {
      query = query.lte("published_at", params.to);
    }

    const ascending = params.sort === "oldest";
    const rangeStart = (page - 1) * limit;

    const { data, error, count } = await query
      .order("published_at", { ascending, nullsFirst: false })
      .order("id", { ascending: true })
      .range(rangeStart, rangeStart + limit - 1);

    if (error) {
      console.error("[news] article list query failed", { code: error.code });
      return { status: "unavailable" };
    }

    const rows = asRecordArray(data) as ArticleCardRow[];
    const articles = rows
      .map((row) => toArticleCard(row, params.locale))
      .filter((article): article is ArticleCard => article !== null);
    const total = typeof count === "number" ? count : articles.length;

    return {
      status: "ok",
      articles,
      total,
      page,
      pageSize: limit,
      totalPages: total > 0 ? Math.ceil(total / limit) : 0,
    };
  } catch (error) {
    console.error(
      "[news] article list query threw",
      error instanceof Error ? error.message : "unknown",
    );
    return { status: "unavailable" };
  }
}

/** Derniers articles publiés (accueil). */
export async function getLatestArticles(
  locale: Locale,
  limit = 3,
): Promise<{ status: "ok"; articles: ArticleCard[] } | { status: "unavailable" }> {
  const result = await getArticleList({ locale, page: 1, limit });

  if (result.status !== "ok") {
    return result;
  }

  return { status: "ok", articles: result.articles };
}

/** Articles publiés de la même catégorie, hors article courant. */
export async function getRelatedArticles(params: {
  locale: Locale;
  categorySlug: string;
  excludeId: string;
  limit?: number;
}): Promise<{ status: "ok"; articles: ArticleCard[] } | { status: "unavailable" }> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return { status: "unavailable" };
  }

  try {
    const { data, error } = await supabase
      .from("articles")
      .select(cardSelect(true))
      .eq("status", "published")
      .eq("article_categories.categories.slug", params.categorySlug)
      .neq("id", params.excludeId)
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("id", { ascending: true })
      .limit(Math.max(1, Math.min(6, params.limit ?? 3)));

    if (error) {
      console.error("[news] related articles query failed", { code: error.code });
      return { status: "unavailable" };
    }

    const articles = (asRecordArray(data) as ArticleCardRow[])
      .map((row) => toArticleCard(row, params.locale))
      .filter((article): article is ArticleCard => article !== null);

    return { status: "ok", articles };
  } catch (error) {
    console.error(
      "[news] related articles query threw",
      error instanceof Error ? error.message : "unknown",
    );
    return { status: "unavailable" };
  }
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
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return { status: "unavailable" };
  }

  try {
    const { data, error } = await supabase
      .from("articles")
      .select(ARTICLE_DETAIL_SELECT)
      .eq("slug", params.slug)
      .eq("status", "published")
      .maybeSingle();

    if (error) {
      console.error("[news] article detail query failed", { code: error.code });
      return { status: "unavailable" };
    }

    if (!data) {
      return { status: "not_found" };
    }

    const row = asRecord(data) as ArticleDetailRow;
    const article = toArticleDetail(
      row,
      await readDeepAnalysis(String(row.id), params.locale),
      params.locale,
      params.includeDeepAnalysis,
    );

    if (!article) {
      return { status: "not_found" };
    }

    return { status: "ok", article };
  } catch (error) {
    console.error(
      "[news] article detail query threw",
      error instanceof Error ? error.message : "unknown",
    );
    return { status: "unavailable" };
  }
}
