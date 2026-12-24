import type { MetadataRoute } from "next";

import {
  articlePath,
  categoriesPath,
  categoryPath,
  contentPath,
  newsPath,
  pricingPath,
  vulnerabilitiesPath,
  vulnerabilityPath,
} from "@/lib/content/paths";
import { locales, localizedPath, type Locale } from "@/lib/i18n/config";
import { LEGAL_PAGES } from "@/lib/legal/documents";

export type SitemapContent = {
  articles: { slug: string; updatedAt: string | null }[];
  categories: { slug: string }[];
  vulnerabilities: { cveId: string; updatedAt: string | null }[];
};

type Page = { path: (locale: Locale) => string; updatedAt?: string | null };

/** Chaque page dans ses deux langues, avec le lien vers l'autre. */
export function buildSitemap(
  siteUrl: string,
  content: SitemapContent,
  withLegalPages: boolean,
): MetadataRoute.Sitemap {
  const pages: Page[] = [
    { path: (locale) => localizedPath(locale) },
    { path: newsPath },
    { path: categoriesPath },
    { path: vulnerabilitiesPath },
    { path: pricingPath },
    ...(withLegalPages ? LEGAL_PAGES : []).map((page) => ({
      path: (locale: Locale) => contentPath(locale, page),
    })),
    ...content.categories.map(({ slug }) => ({
      path: (locale: Locale) => categoryPath(locale, slug),
    })),
    ...content.articles.map(({ slug, updatedAt }) => ({
      path: (locale: Locale) => articlePath(locale, slug),
      updatedAt,
    })),
    ...content.vulnerabilities.map(({ cveId, updatedAt }) => ({
      path: (locale: Locale) => vulnerabilityPath(locale, cveId),
      updatedAt,
    })),
  ];

  return pages.flatMap(({ path, updatedAt }) => {
    const languages = Object.fromEntries(
      locales.map((locale) => [locale, `${siteUrl}${path(locale)}`]),
    );

    return locales.map((locale) => ({
      url: `${siteUrl}${path(locale)}`,
      ...(updatedAt ? { lastModified: updatedAt } : {}),
      alternates: { languages },
    }));
  });
}
