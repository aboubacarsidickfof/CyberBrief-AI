import "server-only";

import type { Locale } from "@/lib/i18n/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Catégories éditoriales actives, localisées (lecture publique via RLS). */

export type CategorySummary = {
  id: string;
  slug: string;
  icon: string | null;
  color: string | null;
  name: string;
  description: string | null;
};

export type CategoryListResult =
  { status: "ok"; categories: CategorySummary[] } | { status: "unavailable" };

export type CategoryResult =
  { status: "ok"; category: CategorySummary } | { status: "not_found" } | { status: "unavailable" };

type CategoryTranslation = {
  locale?: unknown;
  name?: unknown;
  description?: unknown;
};

type CategoryRow = {
  id?: unknown;
  slug?: unknown;
  icon?: unknown;
  color?: unknown;
  category_translations?: unknown;
};

const CATEGORY_SELECT =
  "id, slug, icon, color, sort_order, category_translations ( locale, name, description )";

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function toCategorySummary(value: unknown, locale: Locale): CategorySummary | null {
  const row = asRecord(value) as CategoryRow | null;
  const id = asString(row?.id);
  const slug = asString(row?.slug);

  if (!row || !id || !slug) {
    return null;
  }

  const translations = Array.isArray(row.category_translations)
    ? row.category_translations
        .map((entry) => asRecord(entry) as CategoryTranslation | null)
        .filter((entry): entry is CategoryTranslation => entry !== null)
    : [];

  const translation =
    translations.find((entry) => entry.locale === locale) ?? translations[0] ?? null;

  return {
    id,
    slug,
    icon: asString(row.icon),
    color: asString(row.color),
    name: asString(translation?.name) ?? slug,
    description: asString(translation?.description),
  };
}

/** Liste des catégories actives triées par ordre d'affichage. */
export async function getCategoryList(locale: Locale): Promise<CategoryListResult> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return { status: "unavailable" };
  }

  try {
    const { data, error } = await supabase
      .from("categories")
      .select(CATEGORY_SELECT)
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("slug", { ascending: true });

    if (error) {
      console.error("[categories] list query failed", { code: error.code });
      return { status: "unavailable" };
    }

    const categories = (Array.isArray(data) ? data : [])
      .map((row) => toCategorySummary(row, locale))
      .filter((category): category is CategorySummary => category !== null);

    return { status: "ok", categories };
  } catch (error) {
    console.error(
      "[categories] list query threw",
      error instanceof Error ? error.message : "unknown",
    );
    return { status: "unavailable" };
  }
}

/** Catégorie active par slug (404 côté page si absente ou inactive). */
export async function getCategoryBySlug(slug: string, locale: Locale): Promise<CategoryResult> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return { status: "unavailable" };
  }

  try {
    const { data, error } = await supabase
      .from("categories")
      .select(CATEGORY_SELECT)
      .eq("slug", slug)
      .eq("is_active", true)
      .maybeSingle();

    if (error) {
      console.error("[categories] detail query failed", { code: error.code });
      return { status: "unavailable" };
    }

    if (!data) {
      return { status: "not_found" };
    }

    const category = toCategorySummary(data, locale);

    if (!category) {
      return { status: "not_found" };
    }

    return { status: "ok", category };
  } catch (error) {
    console.error(
      "[categories] detail query threw",
      error instanceof Error ? error.message : "unknown",
    );
    return { status: "unavailable" };
  }
}
