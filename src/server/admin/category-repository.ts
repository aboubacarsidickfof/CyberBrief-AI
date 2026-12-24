import "server-only";

import { attempt } from "@/server/db/attempt";
import { getAdminCategory } from "@/server/queries/admin-categories";

import { getAdminAccess, insertWithSlug, updateVersion } from "./access";
import type { CategoryRepository } from "./categories";
import { createAdminLogWriter } from "./log-writer";

/** Dépôt des catégories : lecture et écriture avec la session de l'administrateur (RLS). */
export async function createCategoryRepository(): Promise<CategoryRepository | null> {
  const access = await getAdminAccess();

  if (!access) {
    return null;
  }

  const { session, trusted } = access;

  return {
    ...createAdminLogWriter(trusted),
    getCategory: getAdminCategory,

    insertCategory: (row) =>
      insertWithSlug("category", session, (tx) =>
        tx.insertInto("categories").values(row).execute(),
      ),

    updateCategory: (id, version, patch) =>
      updateVersion("category", session, (tx) =>
        tx
          .updateTable("categories")
          .set(patch)
          .where("id", "=", id)
          .where("updated_at", "=", version)
          .returning("id")
          .executeTakeFirst(),
      ),

    async saveTexts(id, texts) {
      const saved = await attempt("[admin] category texts", () =>
        session((tx) =>
          tx
            .insertInto("category_translations")
            .values([
              { category_id: id, locale: "fr", ...texts.fr },
              { category_id: id, locale: "en", ...texts.en },
            ])
            .onConflict((conflict) =>
              conflict.columns(["category_id", "locale"]).doUpdateSet((eb) => ({
                name: eb.ref("excluded.name"),
                description: eb.ref("excluded.description"),
              })),
            )
            .execute(),
        ),
      );

      return saved.ok;
    },
  };
}
