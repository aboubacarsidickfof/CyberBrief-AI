import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AdminCategoryRecord } from "@/server/admin/categories";
import type { CategoryRow, CategoryTranslationRow, Database } from "@/types/database";

/** Lectures des catégories, inactives comprises (RLS de l'administrateur). */

const COLUMNS = "id, slug, sort_order, is_active, updated_at";
const TEXT_COLUMNS = "category_id, locale, name, description";

function toRecord(
  row: Pick<CategoryRow, "id" | "slug" | "sort_order" | "is_active" | "updated_at">,
  texts: CategoryTranslationRow[],
): AdminCategoryRecord {
  return {
    ...row,
    texts: Object.fromEntries(
      texts
        .filter(({ category_id }) => category_id === row.id)
        .map(({ locale, name, description }) => [locale, { name, description }]),
    ),
  };
}

export async function listAdminCategories(): Promise<AdminCategoryRecord[] | null> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return null;
  }

  const [categories, texts] = await Promise.all([
    supabase.from("categories").select(COLUMNS).order("sort_order").order("slug"),
    supabase.from("category_translations").select(TEXT_COLUMNS),
  ]);
  const error = categories.error ?? texts.error;

  if (error) {
    console.error("[admin] category list failed", { code: error.code });
    return null;
  }

  return (categories.data ?? []).map((row) => toRecord(row, texts.data ?? []));
}

export async function getAdminCategory(
  id: string,
): Promise<{ status: "ok"; category: AdminCategoryRecord } | { status: "not_found" | "error" }> {
  const supabase: SupabaseClient<Database> | null = await createSupabaseServerClient();

  if (!supabase) {
    return { status: "error" };
  }

  const [category, texts] = await Promise.all([
    supabase.from("categories").select(COLUMNS).eq("id", id).maybeSingle(),
    supabase.from("category_translations").select(TEXT_COLUMNS).eq("category_id", id),
  ]);
  const error = category.error ?? texts.error;

  if (error) {
    console.error("[admin] category read failed", { code: error.code });
    return { status: "error" };
  }

  return category.data
    ? { status: "ok", category: toRecord(category.data, texts.data ?? []) }
    : { status: "not_found" };
}
