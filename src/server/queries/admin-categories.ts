import "server-only";

import type { AdminCategoryRecord } from "@/server/admin/categories";
import { attempt } from "@/server/db/attempt";
import { getReader } from "@/server/db/reader";
import type { CategoryRow, CategoryTranslationRow } from "@/types/database";

/** Lectures des catégories, inactives comprises (RLS de l'administrateur). */

const COLUMNS = ["id", "slug", "sort_order", "is_active", "updated_at"] as const;
const TEXT_COLUMNS = ["category_id", "locale", "name", "description"] as const;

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
  const reader = await getReader();

  if (!reader) {
    return null;
  }

  const read = await attempt("[admin] category list", () =>
    reader(async (tx) => {
      const texts = await tx.selectFrom("category_translations").select(TEXT_COLUMNS).execute();
      const rows = await tx
        .selectFrom("categories")
        .select(COLUMNS)
        .orderBy("sort_order")
        .orderBy("slug")
        .execute();

      return rows.map((row) => toRecord(row, texts));
    }),
  );

  return read.ok ? read.value : null;
}

export async function getAdminCategory(
  id: string,
): Promise<{ status: "ok"; category: AdminCategoryRecord } | { status: "not_found" | "error" }> {
  const reader = await getReader();

  if (!reader) {
    return { status: "error" };
  }

  const read = await attempt("[admin] category read", () =>
    reader(async (tx) => {
      const row = await tx
        .selectFrom("categories")
        .select(COLUMNS)
        .where("id", "=", id)
        .executeTakeFirst();
      const texts = await tx
        .selectFrom("category_translations")
        .select(TEXT_COLUMNS)
        .where("category_id", "=", id)
        .execute();

      return row && toRecord(row, texts);
    }),
  );

  if (!read.ok) {
    return { status: "error" };
  }

  return read.value ? { status: "ok", category: read.value } : { status: "not_found" };
}
