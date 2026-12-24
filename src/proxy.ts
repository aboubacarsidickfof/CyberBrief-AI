import { NextResponse, type NextRequest } from "next/server";

import { authPath, isProtectedPath } from "@/lib/auth/paths";
import { canonicalContentPath } from "@/lib/content/paths";
import { isLocale, LOCALE_COOKIE_NAME, negotiateLocale, type Locale } from "@/lib/i18n/config";
import { getAccounts, visitorHeaders } from "@/server/auth";
import { SESSION_COOKIE_PREFIX, type SessionCookie } from "@/server/auth/accounts";

/**
 * Proxy (ex-middleware en Next.js 16).
 *
 * 1. Résolution de la langue : redirige toute requête sans préfixe de langue
 *    vers `/{locale}/...` (cookie `NEXT_LOCALE`, puis `Accept-Language`, puis
 *    français par défaut).
 * 2. Prolongation de la session : une page ne peut pas poser de cookie, le proxy
 *    renouvelle donc une session ancienne et efface celle qui n'existe plus.
 * 3. Garde optimiste de l'espace personnel : sans session valide, redirection
 *    immédiate vers la connexion. L'autorisation réelle reste vérifiée côté
 *    serveur (DAL) dans chaque page et chaque Server Action.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  const firstSegment = pathname.split("/")[1];

  // Chemin sans langue supportée : redirection localisée.
  if (!firstSegment || !isLocale(firstSegment)) {
    const locale = resolvePreferredLocale(request);
    const url = request.nextUrl.clone();
    url.pathname = pathname === "/" ? `/${locale}` : `/${locale}${pathname}`;
    return NextResponse.redirect(url);
  }

  const locale: Locale = firstSegment;

  // Slug de section de mauvaise langue : redirection canonique en conservant
  // la query string (filtres, recherche, pagination).
  const canonicalPath = canonicalContentPath(locale, pathname);

  if (canonicalPath) {
    const url = request.nextUrl.clone();
    url.pathname = canonicalPath;
    return NextResponse.redirect(url);
  }

  const accounts = getAccounts();

  if (!accounts) {
    return NextResponse.next();
  }

  const hasSessionCookie = request.cookies
    .getAll()
    .some(({ name }) => name.includes(`${SESSION_COOKIE_PREFIX}.session_token`));
  let isSignedIn = false;
  let cookies: SessionCookie[] = [];

  if (hasSessionCookie) {
    try {
      const result = await accounts.readSession(visitorHeaders(request.headers), { refresh: true });
      isSignedIn = result.session !== null;
      cookies = result.cookies;
    } catch {
      console.error("[auth] session check failed");
    }
  }

  const response =
    isProtectedPath(pathname) && !isSignedIn
      ? NextResponse.redirect(buildLoginRedirect(request, locale))
      : NextResponse.next();

  if (cookies.length > 0) {
    // Un cache partagé ne doit jamais garder la session d'un lecteur.
    response.headers.set("Cache-Control", "private, no-store");

    for (const cookie of cookies) {
      response.cookies.set(cookie);
    }
  }

  return response;
}

function buildLoginRedirect(request: NextRequest, locale: Locale): URL {
  const url = request.nextUrl.clone();
  url.pathname = authPath(locale, "login");
  url.search = "";
  url.searchParams.set("suivant", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return url;
}

function resolvePreferredLocale(request: NextRequest): Locale {
  const cookieLocale = request.cookies.get(LOCALE_COOKIE_NAME)?.value;
  if (cookieLocale && isLocale(cookieLocale)) {
    return cookieLocale;
  }

  return negotiateLocale(request.headers.get("accept-language"));
}

export const config = {
  matcher: [
    /*
     * Applique le proxy à toutes les routes sauf :
     * - /api/*            (API JSON versionnée)
     * - /_next/static/*   (assets de build)
     * - /_next/image/*    (optimisation d'images)
     * - fichiers statiques (favicon, robots.txt, sitemap.xml, manifest, etc.)
     */
    "/((?!api|_next/static|_next/image|favicon.ico|icon|apple-icon|robots.txt|sitemap.xml|manifest.webmanifest|.*\\..*).*)",
  ],
};
