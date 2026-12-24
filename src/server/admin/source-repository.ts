import "server-only";

import { getAdminAccess, insertWithSlug, readOne, updateVersion } from "./access";
import { createAdminLogWriter } from "./log-writer";
import type { SourceRepository } from "./sources";

/**
 * Dépôt des sources. L'écriture passe par la session de l'administrateur
 * (RLS). La lecture complète utilise `service_role` : `feed_url` et
 * `gmail_label` ne sont lisibles par aucun compte. L'action vérifie le rôle
 * avant de créer ce dépôt.
 */
export async function createSourceRepository(): Promise<SourceRepository | null> {
  const access = await getAdminAccess();

  if (!access) {
    return null;
  }

  const { session, trusted } = access;

  return {
    ...createAdminLogWriter(trusted),

    getSource: (id) =>
      readOne("source", trusted, (tx) =>
        tx.selectFrom("sources").selectAll().where("id", "=", id).executeTakeFirst(),
      ),

    insertSource: (row) =>
      insertWithSlug("source", session, (tx) => tx.insertInto("sources").values(row).execute()),

    updateSource: (id, version, patch) =>
      updateVersion("source", session, (tx) =>
        tx
          .updateTable("sources")
          .set(patch)
          .where("id", "=", id)
          .where("updated_at", "=", version)
          .returning("id")
          .executeTakeFirst(),
      ),
  };
}
