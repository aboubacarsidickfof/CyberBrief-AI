import type { MetadataRoute } from "next";

import { getSiteUrl } from "@/lib/site";
import { buildSitemap } from "@/lib/sitemap";
import { getLegal } from "@/server/legal";
import { getSitemapContent } from "@/server/queries/sitemap";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return buildSitemap(getSiteUrl(), await getSitemapContent(), getLegal() !== null);
}
