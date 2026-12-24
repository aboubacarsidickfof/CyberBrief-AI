import "server-only";

import { cache } from "react";

import type { Locale } from "@/lib/i18n/config";
import type { EmailFrequency } from "@/lib/validation/emails";
import type { Tx } from "@/server/db";
import { attempt } from "@/server/db/attempt";
import { getReader } from "@/server/db/reader";
import type { AlertRow } from "@/types/database";

import { cardFields, toArticleCard, type ArticleCard } from "./news";

/** Alertes et notifications du lecteur courant (RLS et filtre `user_id`). */

export type AlertSummary = Pick<
  AlertRow,
  "id" | "name" | "keywords" | "category_ids" | "min_criticality" | "is_active" | "updated_at"
>;

export async function getAlerts(userId: string): Promise<AlertSummary[] | null> {
  const reader = await getReader();

  if (!reader) {
    return null;
  }

  const read = await attempt("[account] alert list query", () =>
    reader((tx) =>
      tx
        .selectFrom("alerts")
        .select([
          "id",
          "name",
          "keywords",
          "category_ids",
          "min_criticality",
          "is_active",
          "updated_at",
        ])
        .where("user_id", "=", userId)
        .orderBy("created_at")
        .orderBy("id")
        .execute(),
    ),
  );

  return read.ok ? read.value : null;
}

/** `null` si la lecture échoue. */
export async function getEmailFrequency(userId: string): Promise<EmailFrequency | null> {
  const reader = await getReader();

  if (!reader) {
    return null;
  }

  const read = await attempt("[account] email preference query", () =>
    reader((tx) =>
      tx
        .selectFrom("user_preferences")
        .select(["email_notifications", "alert_frequency"])
        .where("user_id", "=", userId)
        .executeTakeFirst(),
    ),
  );

  if (!read.ok) {
    return null;
  }

  return read.value?.email_notifications ? read.value.alert_frequency : "none";
}

export type NotificationEntry = {
  id: string;
  alertName: string | null;
  createdAt: string;
  isRead: boolean;
  article: ArticleCard;
};

export type NotificationPage =
  | {
      status: "ok";
      entries: NotificationEntry[];
      page: number;
      totalPages: number;
    }
  | { status: "unavailable" };

type NotificationQuery = { userId: string; locale: Locale; page: number; limit: number };

/** La jointure masque les articles dépubliés ou inaccessibles. */
function visibleNotifications(tx: Tx, userId: string) {
  return tx
    .selectFrom("articles")
    .innerJoin("notifications", "notifications.article_id", "articles.id")
    .where("notifications.user_id", "=", userId)
    .where("articles.status", "=", "published");
}

export async function getNotifications(query: NotificationQuery): Promise<NotificationPage> {
  const reader = await getReader();

  if (!reader) {
    return { status: "unavailable" };
  }

  const { userId, locale, page, limit } = query;
  const read = await attempt("[account] notification list query", () =>
    reader(async (tx) => {
      const notifications = visibleNotifications(tx, userId);
      const { total } = await notifications
        .select((eb) => eb.fn.countAll<number>().as("total"))
        .executeTakeFirstOrThrow();
      const rows = await notifications
        .select(cardFields)
        .select([
          "notifications.id as notification_id",
          "notifications.body",
          "notifications.read_at",
          "notifications.created_at",
        ])
        .orderBy("notifications.created_at", "desc")
        .orderBy("notifications.id")
        .limit(limit)
        .offset((page - 1) * limit)
        .execute();

      return { total, rows };
    }),
  );

  if (!read.ok) {
    return { status: "unavailable" };
  }

  const { total, rows } = read.value;

  // Page vidée par des suppressions : retour au début de la liste.
  if (page > 1 && rows.length === 0) {
    return getNotifications({ ...query, page: 1 });
  }

  return {
    status: "ok",
    entries: rows.map((row) => ({
      id: row.notification_id,
      alertName: row.body,
      createdAt: row.created_at,
      isRead: row.read_at !== null,
      article: toArticleCard(row, locale),
    })),
    page,
    totalPages: Math.ceil(total / limit),
  };
}

/** Compteur de la cloche, partagé par l'en-tête et la page. Zéro si la lecture échoue. */
export const countUnreadNotifications = cache(async (userId: string): Promise<number> => {
  const reader = await getReader();

  if (!reader) {
    return 0;
  }

  const read = await attempt("[account] unread count", () =>
    reader((tx) =>
      visibleNotifications(tx, userId)
        .where("notifications.read_at", "is", null)
        .select((eb) => eb.fn.countAll<number>().as("total"))
        .executeTakeFirstOrThrow(),
    ),
  );

  return read.ok ? read.value.total : 0;
});
