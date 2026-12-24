import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { EmailFrequency } from "@/lib/validation/emails";
import type { AlertChange, AlertRequest, NotificationChange } from "@/lib/validation/alerts";

/**
 * Alertes et notifications du lecteur : tout passe par sa session (RLS), avec
 * un filtre `user_id` explicite.
 */

export type AlertResult = "ok" | "not_found" | "limit_reached" | "unavailable";

type QueryError = { code?: string; message?: string };

function failure(operation: string, error: QueryError): AlertResult {
  if (error.message === "alert_limit_reached") {
    return "limit_reached";
  }

  console.error(`[account] ${operation} failed`, { code: error.code });
  return "unavailable";
}

export async function saveAlert(
  { id, values }: AlertRequest,
  userId: string,
): Promise<AlertResult> {
  const session = await createSupabaseServerClient();

  if (!session) {
    return "unavailable";
  }

  if (!id) {
    const { error } = await session
      .from("alerts")
      .insert({ ...values, user_id: userId, frequency: "instant" });

    return error ? failure("alert creation", error) : "ok";
  }

  const { data, error } = await session
    .from("alerts")
    .update(values)
    .eq("id", id)
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();

  if (error) {
    return failure("alert update", error);
  }

  return data ? "ok" : "not_found";
}

export async function changeAlert(
  { alertId, intent }: AlertChange,
  userId: string,
): Promise<AlertResult> {
  const session = await createSupabaseServerClient();

  if (!session) {
    return "unavailable";
  }

  const table = session.from("alerts");
  const change =
    intent === "delete" ? table.delete() : table.update({ is_active: intent === "resume" });
  const { data, error } = await change
    .eq("id", alertId)
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();

  if (error) {
    return failure("alert change", error);
  }

  // Une alerte déjà supprimée ailleurs donne le résultat voulu.
  return data || intent === "delete" ? "ok" : "not_found";
}

export async function saveEmailFrequency(
  frequency: EmailFrequency,
  userId: string,
): Promise<AlertResult> {
  const session = await createSupabaseServerClient();

  if (!session) {
    return "unavailable";
  }

  const { error } = await session.from("user_preferences").upsert(
    {
      user_id: userId,
      email_notifications: frequency !== "none",
      ...(frequency === "none" ? {} : { alert_frequency: frequency }),
    },
    { onConflict: "user_id" },
  );

  return error ? failure("email preference change", error) : "ok";
}

export async function changeNotifications(
  change: NotificationChange,
  userId: string,
): Promise<AlertResult> {
  const session = await createSupabaseServerClient();

  if (!session) {
    return "unavailable";
  }

  const table = session.from("notifications");
  const query =
    change.intent === "remove"
      ? table.delete().eq("user_id", userId).eq("id", change.notificationId)
      : table
          .update({ read_at: new Date().toISOString() })
          .eq("user_id", userId)
          .is("read_at", null);
  const { error } = await (change.intent === "read"
    ? query.eq("id", change.notificationId)
    : query);

  return error ? failure("notification change", error) : "ok";
}
