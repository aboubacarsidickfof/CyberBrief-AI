import "server-only";

import type { Locale } from "@/lib/i18n/config";
import { toStringList } from "@/lib/content/structure";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AdminFilters } from "@/lib/validation/admin";
import { TRANSLATION_LOCALE } from "@/lib/validation/admin-translations";
import { computeSourceFingerprint } from "@/server/admin/translation";
import type { AdminLogRow, ArticleRow, TranslationStatus } from "@/types/database";

/**
 * Lectures de l'administration, avec la session courante : la RLS ne renvoie
 * les brouillons, analyses et journaux qu'à un administrateur. Les appelants
 * vérifient d'abord le rôle avec `requireAdmin()`. Seul l'article entier est lu
 * en `service_role` : `deep_analysis` n'est lisible par aucun client.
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
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return { status: "unavailable" };
  }

  let query = supabase
    .from("articles")
    .select("id, title, status, criticality, source_name, is_premium, created_at", {
      count: "exact",
    });

  if (filters.status !== "all") {
    query = query.eq("status", filters.status);
  }

  if (filters.criticality) {
    query = query.eq("criticality", filters.criticality);
  }

  if (filters.q) {
    query = query.textSearch("search_vector", filters.q, { type: "websearch", config: "simple" });
  }

  const from = (filters.page - 1) * ADMIN_PAGE_SIZE;
  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(from, from + ADMIN_PAGE_SIZE - 1);

  // PGRST103 : page au-delà du dernier résultat.
  if (error && error.code !== "PGRST103") {
    console.error("[admin] article list failed", { code: error.code });
    return { status: "unavailable" };
  }

  const total = count ?? 0;

  return {
    status: "ok",
    articles: data ?? [],
    total,
    totalPages: Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE)),
  };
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
  const supabase = await createSupabaseServerClient();
  const trusted = createSupabaseAdminClient();

  if (!supabase || !trusted) {
    return { status: "unavailable" };
  }

  const [article, translation, links, categories, names, analysis, logs] = await Promise.all([
    trusted.from("articles").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("article_translations")
      .select("status, source_fingerprint")
      .eq("article_id", id)
      .eq("locale", TRANSLATION_LOCALE)
      .maybeSingle(),
    supabase.from("article_categories").select("category_id").eq("article_id", id),
    supabase.from("categories").select("id, slug, is_active").order("sort_order"),
    supabase.from("category_translations").select("category_id, name").eq("locale", locale),
    supabase
      .from("ai_analyses")
      .select("content")
      .eq("article_id", id)
      .eq("status", "completed")
      // Une traduction ne porte ni CVE ni inconnues.
      .neq("level", "translation")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("admin_logs")
      .select("id, actor_id, action, metadata, created_at")
      .eq("entity_type", "article")
      .eq("entity_id", id)
      .is("metadata->>outcome", null)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const failure = [article, translation, links, categories, names, analysis, logs].find(
    ({ error }) => error,
  );

  if (failure?.error) {
    console.error("[admin] article read failed", { code: failure.error.code });
    return { status: "unavailable" };
  }

  if (!article.data) {
    return { status: "not_found" };
  }

  const actorIds = [...new Set((logs.data ?? []).flatMap(({ actor_id }) => actor_id ?? []))];
  const profiles =
    actorIds.length > 0
      ? await supabase.from("profiles").select("id, display_name").in("id", actorIds)
      : null;
  const nameById = new Map(names.data?.map((row) => [row.category_id, row.name]));
  const actorById = new Map(profiles?.data?.map((row) => [row.id, row.display_name]));
  const selectedCategoryIds = (links.data ?? []).map(({ category_id }) => category_id);
  const output = analysis.data?.content?.output as { unknowns?: unknown } | undefined;

  return {
    status: "ok",
    detail: {
      article: article.data,
      translation: translation.data
        ? {
            status: translation.data.status,
            isStale: translation.data.source_fingerprint !== computeSourceFingerprint(article.data),
          }
        : null,
      // Une catégorie désactivée reste visible si l'article l'utilise déjà.
      categories: (categories.data ?? [])
        .filter((row) => row.is_active || selectedCategoryIds.includes(row.id))
        .map((row) => ({ id: row.id, name: nameById.get(row.id) ?? row.slug })),
      selectedCategoryIds,
      cveIds: toStringList(analysis.data?.content?.cve_ids),
      unknowns: toStringList(output?.unknowns),
      history: (logs.data ?? []).map((log) => ({
        id: log.id,
        action: log.action,
        created_at: log.created_at,
        actorName: (log.actor_id && actorById.get(log.actor_id)) || null,
        reason: typeof log.metadata.reason === "string" ? log.metadata.reason : null,
      })),
    },
  };
}
