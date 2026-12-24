import "server-only";

import { sql, type SqlBool } from "kysely";

import type { AdminLogEntry } from "@/server/admin/log";
import type { Tx } from "@/server/db";

/** Dernières actions réussies sur une fiche, avec le nom de leur auteur. */
export function readAdminHistory(tx: Tx, entityType: AdminLogEntry["entity_type"], id: string) {
  return tx
    .selectFrom("admin_logs")
    .leftJoin("profiles", "profiles.id", "admin_logs.actor_id")
    .select([
      "admin_logs.id",
      "admin_logs.action",
      "admin_logs.metadata",
      "admin_logs.created_at",
      "profiles.display_name as actorName",
    ])
    .where("admin_logs.entity_type", "=", entityType)
    .where("admin_logs.entity_id", "=", id)
    .where(sql<SqlBool>`admin_logs.metadata ->> 'outcome' is null`)
    .orderBy("admin_logs.created_at", "desc")
    .orderBy("admin_logs.id", "desc")
    .limit(20)
    .execute();
}
