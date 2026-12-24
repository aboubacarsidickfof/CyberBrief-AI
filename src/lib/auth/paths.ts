import { isLocale, localizedPath, type Locale } from "@/lib/i18n/config";

/**
 * Routes d'authentification et d'espace personnel, déclinées par langue.
 * Chaque route existe dans les deux langues ; un slug de mauvaise langue
 * redirige vers le slug canonique de la langue courante.
 */
export const authRoutes = {
  login: { fr: "/connexion", en: "/login" },
  signup: { fr: "/inscription", en: "/signup" },
  forgotPassword: { fr: "/mot-de-passe-oublie", en: "/forgot-password" },
  resetPassword: { fr: "/reinitialiser-mot-de-passe", en: "/reset-password" },
  dashboard: { fr: "/tableau-de-bord", en: "/dashboard" },
} as const;

export type AuthRouteKey = keyof typeof authRoutes;

export function authPath(locale: Locale, route: AuthRouteKey): string {
  return localizedPath(locale, authRoutes[route][locale]);
}

/** Pages de l'espace personnel, sous le tableau de bord. */
export const accountRoutes = {
  bookmarks: { fr: "/favoris", en: "/bookmarks" },
  history: { fr: "/historique", en: "/history" },
  feed: { fr: "/ma-veille", en: "/my-feed" },
  alerts: { fr: "/alertes", en: "/alerts" },
  notifications: { fr: "/notifications", en: "/notifications" },
  settings: { fr: "/reglages", en: "/settings" },
} as const;

export type AccountRouteKey = keyof typeof accountRoutes;
export type ReadingListKey = "bookmarks" | "history";

export function accountPath(locale: Locale, route: AccountRouteKey): string {
  return `${authPath(locale, "dashboard")}${accountRoutes[route][locale]}`;
}

export function authCallbackPath(locale: Locale): string {
  return localizedPath(locale, "/auth/callback");
}

/** Ajoute le paramètre `suivant` (déjà validé) à une route d'authentification. */
export function withNextParam(path: string, next?: string | null): string {
  if (!next) {
    return path;
  }

  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}suivant=${encodeURIComponent(next)}`;
}

/**
 * Indique si un chemin localisé correspond à l'espace personnel protégé
 * (tableau de bord et sous-routes) ou à l'administration.
 */
export function isProtectedPath(pathname: string): boolean {
  const segments = pathname.split("/").filter(Boolean);
  const [rawLocale, ...rest] = segments;

  if (!rawLocale || !isLocale(rawLocale) || rest.length === 0) {
    return false;
  }

  const dashboardSegment = authRoutes.dashboard[rawLocale].slice(1);
  return rest[0] === dashboardSegment || rest[0] === "admin";
}

/** N'accepte que des chemins internes à l'application (anti open redirect). */
export function sanitizeNextPath(value: unknown, locale: Locale): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const candidate = value.trim();

  if (candidate.length === 0 || candidate.length > 512) {
    return null;
  }

  // Rejette les schémas, les URLs protocol-relative (//), les antislashs et
  // tout caractère de contrôle.
  if (
    !candidate.startsWith("/") ||
    candidate.startsWith("//") ||
    candidate.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(candidate)
  ) {
    return null;
  }

  try {
    const base = "http://cyberbrief.invalid";
    const parsed = new URL(candidate, base);

    if (parsed.origin !== base) {
      return null;
    }

    // Les chemins doivent rester dans l'espace localisé de l'application.
    if (!candidate.startsWith(`/${locale}/`) && candidate !== `/${locale}`) {
      return null;
    }

    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}
