import "server-only";

import { cache } from "react";

import type { Locale } from "@/lib/i18n/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { EmailFrequency } from "@/lib/validation/emails";
import type { AlertRow } from "@/types/database";

import { cardSelect, toArticleCard, type ArticleCard } from "./news";

/** Alertes et notifications du lecteur courant (RLS et filtre `user_id`). */

export type AlertSummary = Pick<
  AlertRow,
  "id" | "name" | "keywords" | "category_ids" | "min_criticality" | "is_active" | "updated_at"
>;

export async function getAlerts(userId: string): Promise<AlertSummary[] | null> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase
    .from("alerts")
    .select("id, name, keywords, category_ids, min_criticality, is_active, updated_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  if (error) {
    console.error("[account] alert list query failed", { code: error.code });
    return null;
  }

  return data;
}

/** `null` si la lecture échoue. */
export async function getEmailFrequency(userId: string): Promise<EmailFrequency | null> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase
    .from("user_preferences")
    .select("email_notifications, alert_frequency")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error("[account] email preference query failed", { code: error.code });
    return null;
  }

  return data?.email_notifications ? data.alert_frequency : "none";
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

type NotificationQueryRow = {
  id: string;
  body: string | null;
  read_at: string | null;
  created_at: string;
  articles: Parameters<typeof toArticleCard>[0];
};

/** Décalage au-delà de la dernière ligne (PostgREST). */
const RANGE_ERROR = "PGRST103";

/** La jointure `articles!inner` masque les articles dépubliés ou inaccessibles. */
export async function getNotifications(query: NotificationQuery): Promise<NotificationPage> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return { status: "unavailable" };
  }

  const { userId, locale, page, limit } = query;
  const start = (page - 1) * limit;
  const { data, error, count } = await supabase
    .from("notifications")
    .select(`id, body, read_at, created_at, articles!inner ( ${cardSelect(false)} )`, {
      count: "exact",
    })
    .eq("user_id", userId)
    .eq("articles.status", "published")
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(start, start + limit - 1);

  // Page vidée par des suppressions : retour au début de la liste.
  if (page > 1 && (error?.code === RANGE_ERROR || data?.length === 0)) {
    return getNotifications({ ...query, page: 1 });
  }

  if (error) {
    console.error("[account] notification list query failed", { code: error.code });
    return { status: "unavailable" };
  }

  const entries = (data as unknown as NotificationQueryRow[]).flatMap((row) => {
    const article = toArticleCard(row.articles, locale);

    return article
      ? [
          {
            id: row.id,
            alertName: row.body,
            createdAt: row.created_at,
            isRead: row.read_at !== null,
            article,
          },
        ]
      : [];
  });

  return { status: "ok", entries, page, totalPages: Math.ceil((count ?? 0) / limit) };
}

/** Compteur de la cloche, partagé par l'en-tête et la page. Zéro si la lecture échoue. */
export const countUnreadNotifications = cache(async (userId: string): Promise<number> => {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return 0;
  }

  const { count, error } = await supabase
    .from("notifications")
    .select("id, articles!inner ( status )", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null)
    .eq("articles.status", "published");

  if (error) {
    console.error("[account] unread count failed", { code: error.code });
  }

  return count ?? 0;
});
