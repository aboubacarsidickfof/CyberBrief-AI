import { NextResponse, type NextRequest } from "next/server";

import { isLocale, LOCALE_COOKIE_NAME, negotiateLocale, type Locale } from "@/lib/i18n/config";

/**
 * Proxy (ex-middleware en Next.js 16) — résolution de la langue.
 *
 * Rôle : rediriger toute requête sans préfixe de langue vers `/{locale}/...`.
 *   1. Cookie `NEXT_LOCALE` (choix explicite de l'utilisateur) ;
 *   2. En-tête `Accept-Language` du navigateur ;
 *   3. Langue par défaut (`fr`).
 *
 * Ce proxy gère uniquement le routage i18n. L'authentification et les
 * autorisations seront vérifiées côté serveur (layout, actions, routes API),
 * jamais uniquement ici.
 */
export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  const firstSegment = pathname.split("/")[1];

  // Chemin déjà préfixé par une langue supportée : on laisse passer.
  if (firstSegment && isLocale(firstSegment)) {
    return NextResponse.next();
  }

  const locale = resolvePreferredLocale(request);
  const url = request.nextUrl.clone();
  url.pathname = pathname === "/" ? `/${locale}` : `/${locale}${pathname}`;

  return NextResponse.redirect(url);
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
