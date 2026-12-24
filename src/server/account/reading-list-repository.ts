import "server-only";

import type { Tx } from "@/server/db";
import { attempt } from "@/server/db/attempt";
import { getReader } from "@/server/db/reader";

import type { ReadingListRepository } from "./reading-list";

/** Dépôt du lecteur : tout passe par sa session, donc par la RLS. */
export async function createReadingListRepository(): Promise<ReadingListRepository | null> {
  const reader = await getReader();

  if (!reader) {
    return null;
  }

  const write = async (label: string, run: (tx: Tx) => Promise<unknown>): Promise<boolean> =>
    (await attempt(`[account] ${label}`, () => reader(run))).ok;

  return {
    async canRead(articleId) {
      const read = await attempt("[account] article check", () =>
        reader((tx) =>
          tx
            .selectFrom("articles")
            .select("id")
            .where("id", "=", articleId)
            .where("status", "=", "published")
            .executeTakeFirst(),
        ),
      );

      return read.ok ? read.value !== undefined : null;
    },

    addBookmark: (userId, articleId) =>
      write("bookmark insert", (tx) =>
        tx
          .insertInto("bookmarks")
          .values({ user_id: userId, article_id: articleId })
          .onConflict((conflict) => conflict.doNothing())
          .execute(),
      ),

    removeBookmark: (userId, articleId) =>
      write("bookmark delete", (tx) =>
        tx
          .deleteFrom("bookmarks")
          .where("user_id", "=", userId)
          .where("article_id", "=", articleId)
          .execute(),
      ),

    saveReading: (userId, articleId, readAt) =>
      write("reading upsert", (tx) =>
        tx
          .insertInto("reading_history")
          .values({ user_id: userId, article_id: articleId, read_at: readAt })
          .onConflict((conflict) =>
            conflict.columns(["user_id", "article_id"]).doUpdateSet({ read_at: readAt }),
          )
          .execute(),
      ),

    removeReading: (userId, articleId) =>
      write("reading delete", (tx) =>
        tx
          .deleteFrom("reading_history")
          .where("user_id", "=", userId)
          .where("article_id", "=", articleId)
          .execute(),
      ),

    clearHistory: (userId) =>
      write("history clear", (tx) =>
        tx.deleteFrom("reading_history").where("user_id", "=", userId).execute(),
      ),
  };
}
