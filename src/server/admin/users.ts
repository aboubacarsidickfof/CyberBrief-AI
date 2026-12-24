import type { RoleRequest } from "@/lib/validation/admin-users";
import type { UserRole } from "@/types/database";

import { traced, type AdminLogWriter } from "./log";

/**
 * Changement de rôle, indépendant de Supabase (dépôt injecté). Personne ne
 * modifie son propre rôle : il reste ainsi toujours un administrateur.
 */

export type UserRepository = AdminLogWriter & {
  getUserRole(
    id: string,
  ): Promise<{ status: "ok"; role: UserRole; version: string } | { status: "not_found" | "error" }>;
  updateUserRole(
    id: string,
    version: string,
    role: UserRole,
    grantedBy: string,
  ): Promise<"updated" | "conflict" | "error">;
};

export type ChangeRoleResult = {
  status: "ok" | "self" | "not_found" | "conflict" | "unavailable";
};

export async function changeUserRole(
  { userId, version, role }: RoleRequest,
  { repository, actorId }: { repository: UserRepository; actorId: string },
): Promise<ChangeRoleResult> {
  if (userId.toLowerCase() === actorId.toLowerCase()) {
    return { status: "self" };
  }

  const found = await repository.getUserRole(userId);

  if (found.status !== "ok") {
    return { status: found.status === "not_found" ? "not_found" : "unavailable" };
  }

  if (found.version !== version) {
    return { status: "conflict" };
  }

  if (found.role === role) {
    return { status: "ok" };
  }

  return traced(
    repository,
    {
      actor_id: actorId,
      action: "user.role",
      entity_type: "user",
      entity_id: userId,
      metadata: { from: found.role, to: role },
    },
    () => repository.updateUserRole(userId, version, role, actorId),
  );
}
