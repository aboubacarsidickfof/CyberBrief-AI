import {
  accountPath,
  accountRoutes,
  authPath,
  authRoutes,
  sanitizeNextPath,
  type AccountRouteKey,
  type AuthRouteKey,
} from "@/lib/auth/paths";
import { isLocale, localizedPath, type Locale } from "@/lib/i18n/config";
import { MONITORING_VIEWS, type MonitoringFilters } from "@/lib/validation/admin-monitoring";

/**
 * Routes publiques du centre de contenu, déclinées par langue.
 *
 * Les slugs sont localisés (FR / EN) ; les slugs de mauvaise langue sont
 * redirigés vers le slug canonique de la langue courante par les pages.
 * Ce module est pur (utilisable côté serveur, proxy et composants clients).
 */
export const contentRoutes = {
  news: { fr: "/actualites", en: "/news" },
  categories: { fr: "/categories", en: "/categories" },
  search: { fr: "/recherche", en: "/search" },
  vulnerabilities: { fr: "/vulnerabilites", en: "/vulnerabilities" },
  pricing: { fr: "/tarifs", en: "/pricing" },
  unsubscribe: { fr: "/desinscription", en: "/unsubscribe" },
  newsletterConfirm: { fr: "/confirmer-newsletter", en: "/confirm-newsletter" },
  legalNotice: { fr: "/mentions-legales", en: "/legal-notice" },
  privacy: { fr: "/confidentialite", en: "/privacy" },
  terms: { fr: "/conditions", en: "/terms" },
} as const;

export type ContentRouteKey = keyof typeof contentRoutes;

/** Chemin d'une section publique dans la langue demandée (ex. `/fr/actualites`). */
export function contentPath(locale: Locale, key: ContentRouteKey): string {
  return localizedPath(locale, contentRoutes[key][locale]);
}

export function newsPath(locale: Locale): string {
  return contentPath(locale, "news");
}

export function categoriesPath(locale: Locale): string {
  return contentPath(locale, "categories");
}

export function searchPath(locale: Locale): string {
  return contentPath(locale, "search");
}

export function vulnerabilitiesPath(locale: Locale): string {
  return contentPath(locale, "vulnerabilities");
}

export function pricingPath(locale: Locale): string {
  return contentPath(locale, "pricing");
}

/** Désinscription des e-mails, sans connexion (`?token=…`). */
export function unsubscribePath(locale: Locale): string {
  return contentPath(locale, "unsubscribe");
}

/** Confirmation de l'inscription à la newsletter (`?token=…`). */
export function newsletterConfirmPath(locale: Locale): string {
  return contentPath(locale, "newsletterConfirm");
}

/** Fiche article : `/fr/actualites/<slug>` ou `/en/news/<slug>`. */
export function articlePath(locale: Locale, slug: string): string {
  return `${newsPath(locale)}/${encodeURIComponent(slug)}`;
}

/** Page catégorie : `/fr/categories/<slug>` ou `/en/categories/<slug>`. */
export function categoryPath(locale: Locale, slug: string): string {
  return `${categoriesPath(locale)}/${encodeURIComponent(slug)}`;
}

/** URL d'une page catégorie avec pagination (`?page=…`). */
export function categoryListHref(locale: Locale, slug: string, page?: number): string {
  return appendQuery(categoryPath(locale, slug), {
    page: page && page > 1 ? page : undefined,
  });
}

/** Fiche vulnérabilité : `/fr/vulnerabilites/CVE-…` ou `/en/vulnerabilities/CVE-…`. */
export function vulnerabilityPath(locale: Locale, cveId: string): string {
  return `${vulnerabilitiesPath(locale)}/${encodeURIComponent(cveId)}`;
}

/** Administration : liste des articles (même segment dans les deux langues). */
export function adminPath(locale: Locale): string {
  return localizedPath(locale, "/admin");
}

/** Fiche de relecture d'un article. */
export function adminArticlePath(locale: Locale, id: string): string {
  return `${adminPath(locale)}/articles/${encodeURIComponent(id)}`;
}

/** Liste d'administration filtrée (`pending_review` est le statut par défaut). */
export function adminListHref(
  locale: Locale,
  filters: { status: string; criticality?: string; q?: string; page?: number },
): string {
  return appendQuery(adminPath(locale), {
    status: filters.status === "pending_review" ? undefined : filters.status,
    criticality: filters.criticality,
    q: filters.q,
    page: filters.page && filters.page > 1 ? filters.page : undefined,
  });
}

export function adminSourcesPath(locale: Locale): string {
  return `${adminPath(locale)}/sources`;
}

/** Fiche d'une source (`new` : formulaire de création). */
export function adminSourcePath(locale: Locale, id: string): string {
  return `${adminSourcesPath(locale)}/${encodeURIComponent(id)}`;
}

/** Suivi de l'automatisation et de l'IA ; les valeurs par défaut sont omises. */
export function adminMonitoringHref(locale: Locale, filters?: MonitoringFilters): string {
  return appendQuery(`${adminPath(locale)}/monitoring`, {
    view: filters && filters.view !== "items" ? filters.view : undefined,
    status:
      filters && filters.status !== MONITORING_VIEWS[filters.view][0] ? filters.status : undefined,
    page: filters && filters.page > 1 ? filters.page : undefined,
  });
}

/** Liste des utilisateurs ; les valeurs par défaut sont omises. */
export function adminUsersHref(
  locale: Locale,
  filters?: { q?: string; role?: string; page: number },
): string {
  return appendQuery(`${adminPath(locale)}/users`, {
    q: filters?.q,
    role: filters?.role,
    page: filters && filters.page > 1 ? filters.page : undefined,
  });
}

export function adminUserPath(locale: Locale, id: string): string {
  return `${adminPath(locale)}/users/${encodeURIComponent(id)}`;
}

export function adminCategoriesPath(locale: Locale): string {
  return `${adminPath(locale)}/categories`;
}

/** Fiche d'une catégorie (`new` : formulaire de création). */
export function adminCategoryPath(locale: Locale, id: string): string {
  return `${adminCategoriesPath(locale)}/${encodeURIComponent(id)}`;
}

/** Traduction anglaise d'un article. */
export function adminTranslationPath(locale: Locale, articleId: string): string {
  return `${adminArticlePath(locale, articleId)}/translation`;
}

/** Favoris ou historique du lecteur, avec pagination. */
export function accountListHref(locale: Locale, route: AccountRouteKey, page: number): string {
  return appendQuery(accountPath(locale, route), { page: page > 1 ? page : undefined });
}

export type ArticleListHrefFilters = {
  q?: string;
  category?: string;
  criticality?: string;
  page?: number;
};

/** URL de la liste d'actualités avec filtres et pagination (paramètres omis si vides). */
export function newsListHref(locale: Locale, filters: ArticleListHrefFilters = {}): string {
  return appendQuery(newsPath(locale), {
    q: filters.q,
    category: filters.category,
    criticality: filters.criticality,
    page: filters.page && filters.page > 1 ? filters.page : undefined,
  });
}

export type VulnerabilityListHrefFilters = {
  severity?: string;
  exploited?: "true" | "false";
  product?: string;
  page?: number;
};

/** URL de la liste de vulnérabilités avec filtres et pagination. */
export function vulnerabilitiesListHref(
  locale: Locale,
  filters: VulnerabilityListHrefFilters = {},
): string {
  return appendQuery(vulnerabilitiesPath(locale), {
    severity: filters.severity,
    exploited: filters.exploited,
    product: filters.product,
    page: filters.page && filters.page > 1 ? filters.page : undefined,
  });
}

/** URL de recherche (`?q=…&page=…`). */
export function searchHref(locale: Locale, filters: { q?: string; page?: number } = {}): string {
  return appendQuery(searchPath(locale), {
    q: filters.q,
    page: filters.page && filters.page > 1 ? filters.page : undefined,
  });
}

function appendQuery(base: string, values: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === "") {
      continue;
    }

    params.set(key, String(value));
  }

  const query = params.toString();
  return query ? `${base}?${query}` : base;
}

/**
 * Retourne le chemin canonique d'une route de contenu lorsque le slug de
 * section n'est pas celui de la langue courante (ex. `/fr/news` → `/fr/actualites`),
 * ou `null` si le chemin est déjà canonique ou hors du centre de contenu.
 * Utilisé par le proxy pour rediriger tôt en conservant les paramètres de requête.
 */
export function canonicalContentPath(locale: Locale, pathname: string): string | null {
  const segments = pathname.split("/").filter(Boolean);

  if (segments.length < 2 || segments[0] !== locale) {
    return null;
  }

  const section = segments[1];
  const tail = segments.slice(2);
  let canonicalSection: string | null = null;

  for (const key of Object.keys(contentRoutes) as ContentRouteKey[]) {
    const route = contentRoutes[key];
    const candidates = [route.fr.slice(1), route.en.slice(1)];

    if (section && candidates.includes(section)) {
      canonicalSection = route[locale].slice(1);
      break;
    }
  }

  if (!canonicalSection) {
    return null;
  }

  const canonical = `/${locale}/${[canonicalSection, ...tail].join("/")}`;
  return canonical === pathname ? null : canonical;
}

/**
 * Chemin de la page équivalente dans une autre langue
 * (actualités, article, catégorie, recherche, vulnérabilité, authentification).
 * Utilisé par le sélecteur de langue de l'en-tête ; retourne l'accueil de la
 * langue cible pour toute route inconnue.
 */
export function switchLocalePath(pathname: string, target: Locale): string {
  const segments = pathname.split("/").filter(Boolean);
  const rawLocale = segments[0];

  if (!rawLocale || !isLocale(rawLocale) || segments.length < 2) {
    return localizedPath(target);
  }

  const section = segments[1] ?? "";
  const tail = segments.slice(2);

  if (section === "actualites" || section === "news") {
    return tail[0] ? articlePath(target, tail[0]) : newsPath(target);
  }

  if (section === "categories") {
    return tail[0] ? categoryPath(target, tail[0]) : categoriesPath(target);
  }

  if (section === "recherche" || section === "search") {
    return searchPath(target);
  }

  if (section === "vulnerabilites" || section === "vulnerabilities") {
    return tail[0] ? vulnerabilityPath(target, tail[0]) : vulnerabilitiesPath(target);
  }

  if (section === "tarifs" || section === "pricing") {
    return pricingPath(target);
  }

  if (section === "desinscription" || section === "unsubscribe") {
    return unsubscribePath(target);
  }

  if (section === "confirmer-newsletter" || section === "confirm-newsletter") {
    return newsletterConfirmPath(target);
  }

  for (const key of ["legalNotice", "privacy", "terms"] as const) {
    if (Object.values(contentRoutes[key]).some((route) => route === `/${section}`)) {
      return contentPath(target, key);
    }
  }

  if (section === "admin") {
    // Mêmes segments dans les deux langues.
    return `/${[target, ...segments.slice(1)].join("/")}`;
  }

  if (section === authRoutes.dashboard[rawLocale].slice(1) && tail[0]) {
    for (const key of Object.keys(accountRoutes) as AccountRouteKey[]) {
      if (tail[0] === accountRoutes[key][rawLocale].slice(1)) {
        return accountPath(target, key);
      }
    }
  }

  for (const key of Object.keys(authRoutes) as AuthRouteKey[]) {
    if (section === authRoutes[key][rawLocale].slice(1)) {
      return authPath(target, key);
    }
  }

  return localizedPath(target);
}

/**
 * Adresse de la page équivalente avec ses paramètres (filtres, recherche,
 * pagination, jeton de désinscription). `suivant` contient lui-même une adresse
 * localisée : il est traduit, ou retiré s'il n'est pas interne. Une page sans
 * équivalent mène à l'accueil, sans paramètres.
 */
export function switchLocaleHref(pathname: string, query: string, target: Locale): string {
  const path = switchLocalePath(pathname, target);
  const [locale, ...rest] = pathname.split("/").filter(Boolean);

  if (!locale || !isLocale(locale) || (path === localizedPath(target) && rest.length > 0)) {
    return path;
  }

  const params = new URLSearchParams(query);

  if (params.has("suivant")) {
    const next = sanitizeNextPath(params.get("suivant"), locale);
    params.delete("suivant");

    if (next) {
      const url = new URL(next, "http://cyberbrief.invalid");
      params.set("suivant", switchLocaleHref(url.pathname, url.search, target));
    }
  }

  const search = params.toString();
  return search ? `${path}?${search}` : path;
}
