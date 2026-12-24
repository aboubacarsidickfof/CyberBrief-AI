import "server-only";

import { jsonArrayFrom } from "kysely/helpers/postgres";

import type { Locale } from "@/lib/i18n/config";
import type { Tx } from "@/server/db";
import { attempt } from "@/server/db/attempt";
import { getReader } from "@/server/db/reader";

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

function selectActiveCategories(tx: Tx) {
  return tx
    .selectFrom("categories")
    .select((eb) => [
      "id",
      "slug",
      "icon",
      "color",
      jsonArrayFrom(
        eb
          .selectFrom("category_translations as t")
          .select(["t.locale", "t.name", "t.description"])
          .whereRef("t.category_id", "=", "categories.id")
          .orderBy("t.locale"),
      ).as("texts"),
    ])
    .where("is_active", "=", true);
}

type CategoryRow = Awaited<
  ReturnType<ReturnType<typeof selectActiveCategories>["execute"]>
>[number];

function toCategorySummary({ texts, ...category }: CategoryRow, locale: Locale): CategorySummary {
  const text = texts.find((entry) => entry.locale === locale) ?? texts[0];

  return {
    ...category,
    name: text?.name ?? category.slug,
    description: text?.description ?? null,
  };
}

/** Liste des catégories actives triées par ordre d'affichage. */
export async function getCategoryList(locale: Locale): Promise<CategoryListResult> {
  const reader = await getReader();

  if (!reader) {
    return { status: "unavailable" };
  }

  const read = await attempt("[categories] list query", () =>
    reader((tx) => selectActiveCategories(tx).orderBy("sort_order").orderBy("slug").execute()),
  );

  return read.ok
    ? { status: "ok", categories: read.value.map((row) => toCategorySummary(row, locale)) }
    : { status: "unavailable" };
}

/** Catégorie active par slug (404 côté page si absente ou inactive). */
export async function getCategoryBySlug(slug: string, locale: Locale): Promise<CategoryResult> {
  const reader = await getReader();

  if (!reader) {
    return { status: "unavailable" };
  }

  const read = await attempt("[categories] detail query", () =>
    reader((tx) => selectActiveCategories(tx).where("slug", "=", slug).executeTakeFirst()),
  );

  if (!read.ok) {
    return { status: "unavailable" };
  }

  return read.value
    ? { status: "ok", category: toCategorySummary(read.value, locale) }
    : { status: "not_found" };
}
