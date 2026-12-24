import "server-only";

import { io } from "next/cache";

import type { SitemapContent } from "@/lib/sitemap";
import { getDatabase } from "@/server/db";

/** Un plan du site est limité à 50 000 adresses, et chaque contenu en a deux. */
const MAX_ROWS = 10_000;

/**
 * Contenus publics et gratuits, lus comme un visiteur sans compte.
 *
 * Une erreur est transmise : une réponse 500 fait garder l'ancien plan aux
 * moteurs de recherche, alors qu'un plan incomplet leur ferait croire que des
 * pages ont disparu.
 */
export async function getSitemapContent(): Promise<SitemapContent> {
  const database = getDatabase();

  if (!database) {
    return { articles: [], categories: [], vulnerabilities: [] };
  }

  await io();

  return database.asVisitor(async (tx) => ({
    articles: await tx
      .selectFrom("articles")
      .select(["slug", "updated_at as updatedAt"])
      .where("status", "=", "published")
      .where("is_premium", "=", false)
      .orderBy("published_at", "desc")
      .orderBy("id")
      .limit(MAX_ROWS)
      .execute(),
    categories: await tx
      .selectFrom("categories")
      .select("slug")
      .where("is_active", "=", true)
      .orderBy("slug")
      .limit(MAX_ROWS)
      .execute(),
    vulnerabilities: await tx
      .selectFrom("vulnerabilities")
      .select(["cve_id as cveId", "updated_at as updatedAt"])
      .orderBy("published_at", (order) => order.desc().nullsLast())
      .orderBy("cve_id")
      .limit(MAX_ROWS)
      .execute(),
  }));
}
