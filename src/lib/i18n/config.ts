/**
 * Configuration i18n — module sans dépendance serveur, utilisable partout
 * (proxy, composants serveur et client).
 *
 * Pour ajouter une langue : ajouter son code à `locales`, compléter les
 * libellés ci-dessous, créer `messages/<code>.json` et enregistrer le
 * dictionnaire dans `dictionaries.ts`.
 */

export const locales = ["fr", "en"] as const;

export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "fr";

/** Cookie mémorisant la langue choisie explicitement par l'utilisateur. */
export const LOCALE_COOKIE_NAME = "NEXT_LOCALE";

/** Balise `hreflang` / attribut `lang` pour chaque langue. */
export const localeHtmlLang: Record<Locale, string> = {
  fr: "fr",
  en: "en",
};

/** Locale Open Graph pour chaque langue. */
export const localeOpenGraph: Record<Locale, string> = {
  fr: "fr_FR",
  en: "en_US",
};

/** Nom de chaque langue dans sa propre langue. */
export const localeLabels: Record<Locale, string> = {
  fr: "Français",
  en: "English",
};

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}

/**
 * Choisit la meilleure langue supportée à partir de l'en-tête HTTP
 * `Accept-Language` (ex. « en-US,en;q=0.9,fr;q=0.8 »).
 * Retourne `defaultLocale` si aucune langue supportée n'est trouvée.
 */
export function negotiateLocale(acceptLanguageHeader: string | null | undefined): Locale {
  if (!acceptLanguageHeader) {
    return defaultLocale;
  }

  const ranked = acceptLanguageHeader
    .split(",")
    .map((part, index) => {
      const [rawTag, ...rawParams] = part.trim().split(";");
      const tag = (rawTag ?? "").trim().toLowerCase();
      const base = tag.split("-")[0] ?? "";

      const qParam = rawParams.map((param) => param.trim()).find((param) => param.startsWith("q="));
      const qValue = qParam ? Number.parseFloat(qParam.slice(2)) : 1;

      return {
        base,
        q: Number.isFinite(qValue) ? qValue : 0,
        index,
      };
    })
    .filter((entry) => entry.base !== "" && entry.q > 0)
    // Tri décroissant par qualité, puis par ordre d'apparition (stabilité).
    .sort((a, b) => b.q - a.q || a.index - b.index);

  for (const entry of ranked) {
    if (isLocale(entry.base)) {
      return entry.base;
    }
  }

  return defaultLocale;
}

/**
 * Construit un chemin localisé : `localizedPath("fr", "/actualites")`
 * retourne `/fr/actualites`, `localizedPath("en")` retourne `/en`.
 */
export function localizedPath(locale: Locale, path = "/"): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return normalized === "/" ? `/${locale}` : `/${locale}${normalized}`;
}
