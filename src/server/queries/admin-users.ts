import "server-only";

import type { UserFilters } from "@/lib/validation/admin-users";
import { attempt } from "@/server/db/attempt";
import { callFunction } from "@/server/db/call";
import { getReader } from "@/server/db/reader";
import type { AdminUserRow, SubscriptionRow } from "@/types/database";

import { readAdminHistory } from "./admin-history";

/**
 * Lectures des utilisateurs. La fonction SQL `admin_list_users` vérifie
 * elle-même le rôle ; les appelants passent d'abord par `requireAdmin()`.
 */

const PAGE_SIZE = 20;

export type AdminUserListResult =
  | { status: "ok"; users: AdminUserRow[]; total: number; totalPages: number }
  | { status: "unavailable" };

export async function listAdminUsers(filters: UserFilters): Promise<AdminUserListResult> {
  const reader = await getReader();

  if (!reader) {
    return { status: "unavailable" };
  }

  const read = await attempt("[admin] user list", () =>
    reader((tx) =>
      callFunction(tx, "admin_list_users", {
        ...(filters.q ? { p_search: filters.q } : {}),
        ...(filters.role ? { p_role: filters.role } : {}),
        p_limit: PAGE_SIZE,
        p_offset: (filters.page - 1) * PAGE_SIZE,
      }),
    ),
  );

  if (!read.ok) {
    return { status: "unavailable" };
  }

  const total = read.value[0]?.total ?? 0;

  return {
    status: "ok",
    users: read.value,
    total,
    totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

export type AdminRoleChange = {
  id: number;
  created_at: string;
  actorName: string | null;
  from: string;
  to: string;
};

export type AdminUserDetail = {
  user: AdminUserRow;
  subscription: Pick<
    SubscriptionRow,
    "plan" | "status" | "current_period_end" | "cancel_at_period_end"
  > | null;
  history: AdminRoleChange[];
};

export type AdminUserResult =
  { status: "ok"; detail: AdminUserDetail } | { status: "not_found" } | { status: "unavailable" };

export async function getAdminUser(id: string): Promise<AdminUserResult> {
  const reader = await getReader();

  if (!reader) {
    return { status: "unavailable" };
  }

  const read = await attempt("[admin] user read", () =>
    reader(async (tx) => {
      const [user] = await callFunction(tx, "admin_list_users", { p_user_id: id });
      const subscription = await tx
        .selectFrom("subscriptions")
        .select(["plan", "status", "current_period_end", "cancel_at_period_end"])
        .where("user_id", "=", id)
        .executeTakeFirst();

      return user && { user, subscription, logs: await readAdminHistory(tx, "user", id) };
    }),
  );

  if (!read.ok) {
    return { status: "unavailable" };
  }

  if (!read.value) {
    return { status: "not_found" };
  }

  const { user, subscription, logs } = read.value;

  return {
    status: "ok",
    detail: {
      user,
      subscription: subscription ?? null,
      history: logs.map(({ id: logId, created_at, actorName, metadata }) => ({
        id: logId,
        created_at,
        actorName,
        from: String(metadata.from),
        to: String(metadata.to),
      })),
    },
  };
}
