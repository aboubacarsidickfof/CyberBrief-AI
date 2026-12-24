import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";

import type { ReadingListRepository } from "./reading-list";

function succeeded(operation: string, error: { code: string } | null): boolean {
  if (error) {
    console.error(`[account] ${operation} failed`, { code: error.code });
  }

  return !error;
}

/** Dépôt du lecteur : tout passe par sa session, donc par la RLS. */
export async function createReadingListRepository(): Promise<ReadingListRepository | null> {
  const session = await createSupabaseServerClient();

  if (!session) {
    return null;
  }

  return {
    async canRead(articleId) {
      const { data, error } = await session
        .from("articles")
        .select("id")
        .eq("id", articleId)
        .eq("status", "published")
        .maybeSingle();

      return succeeded("article check", error) ? data !== null : null;
    },

    async addBookmark(userId, articleId) {
      const { error } = await session
        .from("bookmarks")
        .upsert(
          { user_id: userId, article_id: articleId },
          { onConflict: "user_id,article_id", ignoreDuplicates: true },
        );

      return succeeded("bookmark insert", error);
    },

    async removeBookmark(userId, articleId) {
      const { error } = await session
        .from("bookmarks")
        .delete()
        .eq("user_id", userId)
        .eq("article_id", articleId);

      return succeeded("bookmark delete", error);
    },

    async saveReading(userId, articleId, readAt) {
      const { error } = await session
        .from("reading_history")
        .upsert(
          { user_id: userId, article_id: articleId, read_at: readAt },
          { onConflict: "user_id,article_id" },
        );

      return succeeded("reading upsert", error);
    },

    async removeReading(userId, articleId) {
      const { error } = await session
        .from("reading_history")
        .delete()
        .eq("user_id", userId)
        .eq("article_id", articleId);

      return succeeded("reading delete", error);
    },

    async clearHistory(userId) {
      const { error } = await session.from("reading_history").delete().eq("user_id", userId);

      return succeeded("history clear", error);
    },
  };
}
