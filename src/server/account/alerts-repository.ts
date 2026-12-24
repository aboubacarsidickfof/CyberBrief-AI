import "server-only";

import type { EmailFrequency } from "@/lib/validation/emails";
import type { AlertChange, AlertRequest, NotificationChange } from "@/lib/validation/alerts";
import type { Tx } from "@/server/db";
import { attempt } from "@/server/db/attempt";
import { getReader } from "@/server/db/reader";

/**
 * Alertes et notifications du lecteur : tout passe par sa session (RLS), avec
 * un filtre `user_id` explicite.
 */

export type AlertResult = "ok" | "not_found" | "limit_reached" | "unavailable";

const LIMIT_REACHED = "alert_limit_reached";

/** `run` retourne faux si la ligne visée n'existe pas pour ce lecteur. */
async function change(label: string, run: (tx: Tx) => Promise<boolean>): Promise<AlertResult> {
  const reader = await getReader();

  if (!reader) {
    return "unavailable";
  }

  const outcome = await attempt(`[account] ${label}`, () => reader(run), LIMIT_REACHED);

  if (!outcome.ok) {
    return outcome.message === LIMIT_REACHED ? "limit_reached" : "unavailable";
  }

  return outcome.value ? "ok" : "not_found";
}

export function saveAlert({ id, values }: AlertRequest, userId: string): Promise<AlertResult> {
  if (!id) {
    return change("alert creation", async (tx) => {
      await tx
        .insertInto("alerts")
        .values({ ...values, user_id: userId, frequency: "instant" })
        .execute();
      return true;
    });
  }

  return change("alert update", async (tx) => {
    const row = await tx
      .updateTable("alerts")
      .set(values)
      .where("id", "=", id)
      .where("user_id", "=", userId)
      .returning("id")
      .executeTakeFirst();
    return row !== undefined;
  });
}

export function changeAlert(
  { alertId, intent }: AlertChange,
  userId: string,
): Promise<AlertResult> {
  return change("alert change", async (tx) => {
    if (intent === "delete") {
      await tx
        .deleteFrom("alerts")
        .where("id", "=", alertId)
        .where("user_id", "=", userId)
        .execute();
      // Une alerte déjà supprimée ailleurs donne le résultat voulu.
      return true;
    }

    const row = await tx
      .updateTable("alerts")
      .set({ is_active: intent === "resume" })
      .where("id", "=", alertId)
      .where("user_id", "=", userId)
      .returning("id")
      .executeTakeFirst();
    return row !== undefined;
  });
}

export function saveEmailFrequency(
  frequency: EmailFrequency,
  userId: string,
): Promise<AlertResult> {
  const preference = {
    email_notifications: frequency !== "none",
    ...(frequency === "none" ? {} : { alert_frequency: frequency }),
  };

  return change("email preference change", async (tx) => {
    await tx
      .insertInto("user_preferences")
      .values({ user_id: userId, ...preference })
      .onConflict((conflict) => conflict.column("user_id").doUpdateSet(preference))
      .execute();
    return true;
  });
}

export function changeNotifications(
  request: NotificationChange,
  userId: string,
): Promise<AlertResult> {
  return change("notification change", async (tx) => {
    if (request.intent === "remove") {
      await tx
        .deleteFrom("notifications")
        .where("user_id", "=", userId)
        .where("id", "=", request.notificationId)
        .execute();
      return true;
    }

    let update = tx
      .updateTable("notifications")
      .set({ read_at: new Date().toISOString() })
      .where("user_id", "=", userId)
      .where("read_at", "is", null);

    if (request.intent === "read") {
      update = update.where("id", "=", request.notificationId);
    }

    await update.execute();
    return true;
  });
}
