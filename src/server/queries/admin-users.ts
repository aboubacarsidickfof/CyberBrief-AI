import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { UserFilters } from "@/lib/validation/admin-users";
import type { AdminUserRow, SubscriptionRow } from "@/types/database";

/**
 * Lectures des utilisateurs. La fonction SQL `admin_list_users` vérifie
 * elle-même le rôle ; les appelants passent d'abord par `requireAdmin()`.
 */

const PAGE_SIZE = 20;

export type AdminUserListResult =
  | { status: "ok"; users: AdminUserRow[]; total: number; totalPages: number }
  | { status: "unavailable" };

export async function listAdminUsers(filters: UserFilters): Promise<AdminUserListResult> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return { status: "unavailable" };
  }

  const { data, error } = await supabase.rpc("admin_list_users", {
    ...(filters.q ? { p_search: filters.q } : {}),
    ...(filters.role ? { p_role: filters.role } : {}),
    p_limit: PAGE_SIZE,
    p_offset: (filters.page - 1) * PAGE_SIZE,
  });

  if (error) {
    console.error("[admin] user list failed", { code: error.code });
    return { status: "unavailable" };
  }

  const total = data[0]?.total ?? 0;

  return {
    status: "ok",
    users: data,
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
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return { status: "unavailable" };
  }

  const [user, subscription, logs] = await Promise.all([
    supabase.rpc("admin_list_users", { p_user_id: id }),
    supabase
      .from("subscriptions")
      .select("plan, status, current_period_end, cancel_at_period_end")
      .eq("user_id", id)
      .maybeSingle(),
    supabase
      .from("admin_logs")
      .select("id, actor_id, metadata, created_at")
      .eq("entity_type", "user")
      .eq("entity_id", id)
      .is("metadata->>outcome", null)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  const error = user.error ?? subscription.error ?? logs.error;

  if (error) {
    console.error("[admin] user read failed", { code: error.code });
    return { status: "unavailable" };
  }

  const row = user.data?.[0];

  if (!row) {
    return { status: "not_found" };
  }

  const actorIds = [...new Set((logs.data ?? []).flatMap(({ actor_id }) => actor_id ?? []))];
  const profiles =
    actorIds.length > 0
      ? await supabase.from("profiles").select("id, display_name").in("id", actorIds)
      : null;
  const actors = new Map(profiles?.data?.map((profile) => [profile.id, profile.display_name]));

  return {
    status: "ok",
    detail: {
      user: row,
      subscription: subscription.data,
      history: (logs.data ?? []).map((log) => ({
        id: log.id,
        created_at: log.created_at,
        actorName: (log.actor_id && actors.get(log.actor_id)) || null,
        from: String(log.metadata.from),
        to: String(log.metadata.to),
      })),
    },
  };
}
