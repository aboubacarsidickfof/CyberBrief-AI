import "server-only";

import type { SitemapContent } from "@/lib/sitemap";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const PAGE_SIZE = 1000;
/** Un plan du site est limité à 50 000 adresses, et chaque contenu en a deux. */
const MAX_PAGES = 10;

type Page<T> = PromiseLike<{ data: T[] | null; error: { code?: string } | null }>;

/** Supabase renvoie au plus 1 000 lignes à la fois. */
async function readAll<T>(readPage: (from: number, to: number) => Page<T>): Promise<T[]> {
  const rows: T[] = [];

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const { data, error } = await readPage(from, from + PAGE_SIZE - 1);

    if (error) {
      // Une erreur 500 fait garder l'ancien plan aux moteurs de recherche ; un
      // plan incomplet leur ferait croire que des pages ont disparu.
      throw new Error(`[sitemap] read failed (${error.code ?? "unknown"})`);
    }

    rows.push(...(data ?? []));

    if (!data || data.length < PAGE_SIZE) {
      break;
    }
  }

  return rows;
}

/** Contenus publics et gratuits, quelle que soit la personne qui demande. */
export async function getSitemapContent(): Promise<SitemapContent> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return { articles: [], categories: [], vulnerabilities: [] };
  }

  const [articles, categories, vulnerabilities] = await Promise.all([
    readAll((from, to) =>
      supabase
        .from("articles")
        .select("slug, updated_at")
        .eq("status", "published")
        .eq("is_premium", false)
        .order("published_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    readAll((from, to) =>
      supabase
        .from("categories")
        .select("slug")
        .eq("is_active", true)
        .order("slug")
        .range(from, to),
    ),
    readAll((from, to) =>
      supabase
        .from("vulnerabilities")
        .select("cve_id, updated_at")
        .order("published_at", { ascending: false, nullsFirst: false })
        .order("cve_id")
        .range(from, to),
    ),
  ]);

  return {
    articles: articles.map(({ slug, updated_at }) => ({ slug, updatedAt: updated_at })),
    categories,
    vulnerabilities: vulnerabilities.map(({ cve_id, updated_at }) => ({
      cveId: cve_id,
      updatedAt: updated_at,
    })),
  };
}
