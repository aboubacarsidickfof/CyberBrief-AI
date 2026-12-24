import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Catégories actives suivies par le lecteur ; `null` si la lecture échoue. */
export async function getFollowedCategoryIds(userId: string): Promise<string[] | null> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase
    .from("user_favorite_categories")
    .select("category_id, categories!inner ( is_active )")
    .eq("user_id", userId)
    .eq("categories.is_active", true);

  if (error) {
    console.error("[account] followed categories query failed", { code: error.code });
    return null;
  }

  return (data as unknown as { category_id: string }[]).map((row) => row.category_id);
}
