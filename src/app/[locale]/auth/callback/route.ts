import { connection, NextResponse, type NextRequest } from "next/server";

import { authPath, sanitizeNextPath } from "@/lib/auth/paths";
import { defaultLocale, isLocale } from "@/lib/i18n/config";
import { getAccounts, setSessionCookies, visitorHeaders } from "@/server/auth";

function noStoreRedirect(url: URL): NextResponse {
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "no-store");
  return response;
}

/**
 * GET /{locale}/auth/callback
 *
 * Lien de confirmation reçu par e-mail : active le compte et ouvre la session.
 * Un lien déjà utilisé ne connecte personne ; toute erreur renvoie vers la
 * connexion avec un message générique.
 */
export async function GET(
  request: NextRequest,
  context: RouteContext<"/[locale]/auth/callback">,
): Promise<NextResponse> {
  await connection();

  const { locale: rawLocale } = await context.params;
  const locale = isLocale(rawLocale) ? rawLocale : defaultLocale;
  const requestUrl = new URL(request.url);
  const nextPath =
    sanitizeNextPath(requestUrl.searchParams.get("next"), locale) ?? authPath(locale, "dashboard");

  const loginUrl = (state: string) => {
    const url = new URL(authPath(locale, "login"), requestUrl.origin);
    url.searchParams.set("etat", state);
    return url;
  };

  const token = requestUrl.searchParams.get("token");
  const accounts = getAccounts();

  if (!token || !accounts) {
    return noStoreRedirect(loginUrl("lien-invalide"));
  }

  try {
    const { status, cookies } = await accounts.confirmEmail(token, visitorHeaders(request.headers));

    if (status === "ok") {
      await setSessionCookies(cookies);
      return noStoreRedirect(new URL(nextPath, requestUrl.origin));
    }

    return noStoreRedirect(loginUrl(status === "already" ? "email-confirme" : "lien-invalide"));
  } catch {
    console.error("[auth] email confirmation failed");
    return noStoreRedirect(loginUrl("lien-invalide"));
  }
}
