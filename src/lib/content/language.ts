import type { Locale } from "@/lib/i18n/config";

/**
 * Langue des textes de `articles` : l'IA et les relecteurs rédigent en français,
 * quelle que soit la langue de la source (`original_locale`). Les autres
 * langues viennent de `article_translations`.
 */
export const ARTICLE_BASE_LOCALE: Locale = "fr";

/** Langue réellement affichée, et mention « version originale » si elle diffère. */
export function resolveContentLanguage(
  locale: Locale,
  hasTranslation: boolean,
): { contentLocale: Locale; isFallback: boolean } {
  const contentLocale = hasTranslation ? locale : ARTICLE_BASE_LOCALE;

  return { contentLocale, isFallback: contentLocale !== locale };
}
