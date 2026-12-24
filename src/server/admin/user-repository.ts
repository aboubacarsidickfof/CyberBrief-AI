import "server-only";

import { attempt } from "@/server/db/attempt";

import { getAdminAccess, updateVersion } from "./access";
import { createAdminLogWriter } from "./log-writer";
import type { UserRepository } from "./users";

/** Dépôt des rôles : lecture et écriture avec la session de l'administrateur (RLS). */
export async function createUserRepository(): Promise<UserRepository | null> {
  const access = await getAdminAccess();

  if (!access) {
    return null;
  }

  const { session, trusted } = access;

  return {
    ...createAdminLogWriter(trusted),

    async getUserRole(id) {
      const read = await attempt("[admin] role read", () =>
        session((tx) =>
          tx
            .selectFrom("user_roles")
            .select(["role", "updated_at as version"])
            .where("user_id", "=", id)
            .executeTakeFirst(),
        ),
      );

      if (!read.ok) {
        return { status: "error" };
      }

      return read.value ? { status: "ok", ...read.value } : { status: "not_found" };
    },

    updateUserRole: (id, version, role, grantedBy) =>
      updateVersion("role", session, (tx) =>
        tx
          .updateTable("user_roles")
          .set({ role, granted_by: grantedBy })
          .where("user_id", "=", id)
          .where("updated_at", "=", version)
          .returning("user_id")
          .executeTakeFirst(),
      ),
  };
}
