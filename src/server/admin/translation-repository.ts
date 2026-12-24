import "server-only";

import { TRANSLATION_LOCALE } from "@/lib/validation/admin-translations";
import type { TranslateRepository } from "@/server/ai/translate";
import { readMonthlyUsage } from "@/server/ai/usage";
import { ALREADY_EXISTS, attempt } from "@/server/db/attempt";
import { toRow } from "@/server/db/json";

import { getAdminAccess, readOne, updateVersion } from "./access";
import { createAdminLogWriter } from "./log-writer";

/**
 * Dépôt de la traduction anglaise. L'écriture passe par la session de
 * l'administrateur (RLS). `service_role` lit les textes entiers (`deep_analysis`
 * n'est lisible par aucun compte) et écrit `ai_analyses` et `admin_logs`.
 * L'action vérifie le rôle avant de créer ce dépôt.
 */
export async function createTranslationRepository(): Promise<TranslateRepository | null> {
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

    async getTranslation(articleId) {
      const read = await attempt("[admin] translation read", () =>
        trusted((tx) =>
          tx
            .selectFrom("article_translations")
            .selectAll()
            .where("article_id", "=", articleId)
            .where("locale", "=", TRANSLATION_LOCALE)
            .executeTakeFirst(),
        ),
      );

      return read.ok ? { status: "ok", translation: read.value ?? null } : { status: "error" };
    },

    async getMonthlySpendUsd(monthStartIso) {
      return (await readMonthlyUsage(trusted, monthStartIso))?.totalUsd ?? null;
    },

    async insertAnalysis(row) {
      const saved = await attempt("[admin] translation usage", () =>
        trusted((tx) => tx.insertInto("ai_analyses").values(toRow(row)).execute()),
      );

      return saved.ok;
    },

    async saveTranslation(articleId, version, patch) {
      if (version !== null) {
        return updateVersion("translation", session, (tx) =>
          tx
            .updateTable("article_translations")
            .set(toRow(patch))
            .where("article_id", "=", articleId)
            .where("locale", "=", TRANSLATION_LOCALE)
            .where("updated_at", "=", version)
            .returning("article_id")
            .executeTakeFirst(),
        );
      }

      const created = await attempt(
        "[admin] translation insert",
        () =>
          session((tx) =>
            tx
              .insertInto("article_translations")
              .values(toRow({ article_id: articleId, locale: TRANSLATION_LOCALE, ...patch }))
              .execute(),
          ),
        ALREADY_EXISTS,
      );

      if (created.ok) {
        return "created";
      }

      // Une traduction a été créée entre-temps.
      return created.code === ALREADY_EXISTS ? "conflict" : "error";
    },
  };
}
