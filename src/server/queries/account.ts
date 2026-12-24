import "server-only";

import { attempt } from "@/server/db/attempt";
import { getReader } from "@/server/db/reader";

/** Catégories actives suivies par le lecteur ; `null` si la lecture échoue. */
export async function getFollowedCategoryIds(userId: string): Promise<string[] | null> {
  const reader = await getReader();

  if (!reader) {
    return null;
  }

  const read = await attempt("[account] followed categories query", () =>
    reader((tx) =>
      tx
        .selectFrom("user_favorite_categories as followed")
        .innerJoin("categories", "categories.id", "followed.category_id")
        .select("followed.category_id")
        .where("followed.user_id", "=", userId)
        .where("categories.is_active", "=", true)
        .execute(),
    ),
  );

  return read.ok ? read.value.map((row) => row.category_id) : null;
}
