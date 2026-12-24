import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { authPath, isProtectedPath } from "@/lib/auth/paths";
import { canonicalContentPath } from "@/lib/content/paths";
import { isLocale, LOCALE_COOKIE_NAME, negotiateLocale, type Locale } from "@/lib/i18n/config";
import { getSupabaseCookieOptions, getSupabasePublicConfig } from "@/lib/supabase/config";
import { visitorFetch } from "@/lib/supabase/visitor";
import type { Database } from "@/types/database";

/**
 * Proxy (ex-middleware en Next.js 16).
 *
 * 1. Résolution de la langue : redirige toute requête sans préfixe de langue
 *    vers `/{locale}/...` (cookie `NEXT_LOCALE`, puis `Accept-Language`, puis
 *    français par défaut).
 * 2. Rafraîchissement de la session Supabase : les cookies de session sont
 *    mis à jour sur la réponse (et la requête transmise en aval) lorsque
 *    nécessaire. Les en-têtes anti-cache renvoyés par `@supabase/ssr` sont
 *    propagés.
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

  let response = NextResponse.next({ request });
  const config = getSupabasePublicConfig();

  if (!config) {
    return response;
  }

  const hasAuthCookie = request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith("sb-") && cookie.name.includes("-auth-token"));

  if (!hasAuthCookie) {
    if (isProtectedPath(pathname)) {
      return NextResponse.redirect(buildLoginRedirect(request, locale));
    }

    return response;
  }

  const supabase = createServerClient<Database>(config.url, config.publishableKey, {
    cookieOptions: getSupabaseCookieOptions(),
    global: { fetch: visitorFetch(config, request.headers) },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }

        response = NextResponse.next({ request });

        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }

        for (const [key, value] of Object.entries(headers)) {
          response.headers.set(key, value);
        }
      },
    },
  });

  let userId: string | null = null;

  try {
    const { data } = await supabase.auth.getClaims();
    const subject = data?.claims?.sub;
    userId = typeof subject === "string" ? subject : null;
  } catch {
    userId = null;
  }

  if (isProtectedPath(pathname) && !userId) {
    const redirectResponse = NextResponse.redirect(buildLoginRedirect(request, locale));
    copyAuthState(response, redirectResponse);
    return redirectResponse;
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

/** Reporte les cookies de session rafraîchis et les en-têtes anti-cache sur une redirection. */
function copyAuthState(source: NextResponse, target: NextResponse): void {
  for (const setCookie of source.headers.getSetCookie()) {
    target.headers.append("set-cookie", setCookie);
  }

  for (const header of ["cache-control", "expires", "pragma"]) {
    const value = source.headers.get(header);

    if (value) {
      target.headers.set(header, value);
    }
  }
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
