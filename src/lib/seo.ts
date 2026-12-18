import type { Metadata } from "next";

import { localeOpenGraph, locales, type Locale } from "@/lib/i18n/config";
import { siteConfig } from "@/lib/site";

/** Image Open Graph par défaut (fichier public/og-image.png). */
export const defaultOgImage = {
  url: "/og-image.png",
  width: 1200,
  height: 630,
} as const;

type PublicPageMetadataInput = {
  locale: Locale;
  title: string;
  description?: string | null;
  /** Chemin canonique localisé (ex. `/fr/actualites`). */
  path: string;
  /** Chemins alternatifs par langue (hreflang) ; `x-default` pointe vers le FR. */
  languages?: Partial<Record<Locale, string>>;
  /** Pages qui ne doivent pas être indexées (recherche, version de repli…). */
  noindex?: boolean;
  /** Métadonnées d'article (Open Graph `article`). */
  article?: {
    publishedTime?: string | null;
    modifiedTime?: string | null;
  };
  /** Image spécifique (URL `https:` déjà validée) ; sinon l'image par défaut. */
  imageUrl?: string | null;
  imageAlt?: string;
};

/**
 * Métadonnées cohérentes pour les pages publiques : canonique, hreflang,
 * Open Graph, Twitter et indexation. Les pages privées utilisent
 * `privatePageMetadata()` (noindex, nofollow).
 */
export function publicPageMetadata(input: PublicPageMetadataInput): Metadata {
  const description = input.description?.trim() || undefined;
  const imageUrl = input.imageUrl ?? defaultOgImage.url;
  const imageAlt = input.imageAlt ?? siteConfig.name;
  const image =
    imageUrl === defaultOgImage.url
      ? {
          url: defaultOgImage.url,
          width: defaultOgImage.width,
          height: defaultOgImage.height,
          alt: imageAlt,
        }
      : { url: imageUrl, alt: imageAlt };

  const languages: Record<string, string> = {};

  if (input.languages) {
    for (const code of locales) {
      const path = input.languages[code];

      if (path) {
        languages[code] = path;
      }
    }
  }

  const defaultLanguagePath = languages.fr ?? languages.en;

  if (defaultLanguagePath) {
    languages["x-default"] = defaultLanguagePath;
  }

  const hasLanguages = Object.keys(languages).length > 0;
  const openGraph = input.article
    ? {
        type: "article" as const,
        siteName: siteConfig.name,
        locale: localeOpenGraph[input.locale],
        title: input.title,
        ...(description ? { description } : {}),
        url: input.path,
        images: [image],
        ...(input.article.publishedTime ? { publishedTime: input.article.publishedTime } : {}),
        ...(input.article.modifiedTime ? { modifiedTime: input.article.modifiedTime } : {}),
      }
    : {
        type: "website" as const,
        siteName: siteConfig.name,
        locale: localeOpenGraph[input.locale],
        title: input.title,
        ...(description ? { description } : {}),
        url: input.path,
        images: [image],
      };

  return {
    title: input.title,
    ...(description ? { description } : {}),
    alternates: {
      canonical: input.path,
      ...(hasLanguages ? { languages } : {}),
    },
    openGraph,
    twitter: {
      card: "summary_large_image",
      title: input.title,
      ...(description ? { description } : {}),
      images: [imageUrl],
    },
    ...(input.noindex ? { robots: { index: false, follow: true } } : {}),
  };
}
