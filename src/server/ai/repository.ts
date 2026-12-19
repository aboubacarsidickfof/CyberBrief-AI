import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";

import type {
  AiAnalysisPatch,
  AiAnalysisRepository,
  ExistingAnalysis,
  NewAiAnalysisRow,
  NewArticleRow,
} from "./analyze";

/**
 * Dépôt Supabase de la couche IA (`service_role`, `server-only`).
 *
 * Les tables `ai_analyses` et `articles` ne sont pas modifiables par un
 * client, même administrateur : seules les fonctions serveur de confiance
 * écrivent. L'empreinte de cache est stockée dans `ai_analyses.content` et
 * filtrée via le chemin JSON `content->>fingerprint`.
 */

const MONTHLY_ROWS_LIMIT = 5000;

export function createSupabaseAiAnalysisRepository(): AiAnalysisRepository | null {
  const supabase = createSupabaseAdminClient();

  if (!supabase) {
    return null;
  }

  return {
    async getMonthlySpendUsd(monthStartIso: string): Promise<number | null> {
      const { data, error } = await supabase
        .from("ai_analyses")
        .select("estimated_cost_usd")
        .gte("created_at", monthStartIso)
        .order("created_at", { ascending: false })
        .limit(MONTHLY_ROWS_LIMIT);

      if (error) {
        return null;
      }

      let total = 0;

      for (const row of data ?? []) {
        const raw = row.estimated_cost_usd;
        const value = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : 0;

        if (Number.isFinite(value) && value > 0) {
          total += value;
        }
      }

      return Math.round(total * 1_000_000) / 1_000_000;
    },

    async findCompletedAnalysisByFingerprint(
      fingerprint: string,
    ): Promise<ExistingAnalysis | null> {
      const { data, error } = await supabase
        .from("ai_analyses")
        .select("id, article_id, content, model, prompt_version, created_at")
        .eq("status", "completed")
        .filter("content->>fingerprint", "eq", fingerprint)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error || !data) {
        return null;
      }

      return data as ExistingAnalysis;
    },

    async findArticleBySourceUrl(
      sourceUrl: string,
    ): Promise<{ id: string; status: string } | null> {
      const { data, error } = await supabase
        .from("articles")
        .select("id, status")
        .eq("source_url", sourceUrl)
        .limit(1)
        .maybeSingle();

      if (error || !data) {
        return null;
      }

      return data;
    },

    async findCategoryIdBySlug(slug: string): Promise<string | null> {
      const { data, error } = await supabase
        .from("categories")
        .select("id")
        .eq("slug", slug)
        .eq("is_active", true)
        .maybeSingle();

      if (error || !data) {
        return null;
      }

      return data.id;
    },

    async slugExists(slug: string): Promise<boolean> {
      const { data, error } = await supabase
        .from("articles")
        .select("id")
        .eq("slug", slug)
        .limit(1)
        .maybeSingle();

      // En cas d'erreur de lecture, on suppose le slug occupé.
      return Boolean(error || data);
    },

    async insertAnalysis(row: NewAiAnalysisRow): Promise<{ id: string } | { error: string }> {
      const { data, error } = await supabase.from("ai_analyses").insert(row).select("id").single();

      if (error || !data) {
        return { error: error?.message ?? "insertion de l'analyse impossible" };
      }

      return { id: data.id };
    },

    async updateAnalysis(id: string, patch: AiAnalysisPatch): Promise<boolean> {
      const { error } = await supabase.from("ai_analyses").update(patch).eq("id", id);

      return !error;
    },

    async insertArticle(row: NewArticleRow): Promise<{ id: string } | { error: string }> {
      const { data, error } = await supabase.from("articles").insert(row).select("id").single();

      if (error || !data) {
        return { error: error?.message ?? "insertion de l'article impossible" };
      }

      return { id: data.id };
    },

    async addArticleCategory(articleId: string, categoryId: string): Promise<boolean> {
      const { error } = await supabase.from("article_categories").insert({
        article_id: articleId,
        category_id: categoryId,
      });

      return !error;
    },
  };
}
