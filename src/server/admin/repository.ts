import "server-only";

import { attempt } from "@/server/db/attempt";
import { callFunction } from "@/server/db/call";
import { toRow } from "@/server/db/json";

import { getAdminAccess, readOne, updateVersion } from "./access";
import { createAdminLogWriter } from "./log-writer";
import type { ReviewRepository } from "./review";

/**
 * Dépôt de relecture. Les articles sont écrits avec la session de
 * l'administrateur : la RLS (`is_admin()`) reste active. `service_role` sert à
 * écrire `admin_logs` et à lire l'article entier : `deep_analysis` n'est lisible
 * par aucun compte. L'action vérifie le rôle avant de créer ce dépôt.
 */
export async function createReviewRepository(): Promise<ReviewRepository | null> {
  const access = await getAdminAccess();

  if (!access) {
    return null;
  }

  const { session, trusted } = access;

  return {
    ...createAdminLogWriter(trusted),

    getArticle: (id) =>
      readOne("article", trusted, (tx) =>
        tx.selectFrom("articles").selectAll().where("id", "=", id).executeTakeFirst(),
      ),

    updateArticle: (id, version, patch) =>
      updateVersion("article", session, (tx) =>
        tx
          .updateTable("articles")
          .set(toRow(patch))
          .where("id", "=", id)
          .where("updated_at", "=", version)
          .returning("id")
          .executeTakeFirst(),
      ),

    async setCategories(id, categoryIds) {
      const saved = await attempt("[admin] article categories", () =>
        session(async (tx) => {
          let removal = tx.deleteFrom("article_categories").where("article_id", "=", id);

          if (categoryIds.length > 0) {
            removal = removal.where("category_id", "not in", categoryIds);
            await tx
              .insertInto("article_categories")
              .values(categoryIds.map((category_id) => ({ article_id: id, category_id })))
              .onConflict((conflict) => conflict.doNothing())
              .execute();
          }

          await removal.execute();
        }),
      );

      return saved.ok;
    },

    async sendAlerts(id) {
      const sent = await attempt("[admin] alert notification", () =>
        trusted((tx) => callFunction(tx, "notify_article_alerts", { p_article_id: id })),
      );

      return sent.ok;
    },
  };
}
