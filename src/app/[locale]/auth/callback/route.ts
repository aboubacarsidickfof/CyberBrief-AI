import { connection, NextResponse, type NextRequest } from "next/server";

import { authPath, sanitizeNextPath } from "@/lib/auth/paths";
import { defaultLocale, isLocale } from "@/lib/i18n/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ALLOWED_OTP_TYPES = new Set([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

function noStoreRedirect(url: URL): NextResponse {
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "no-store");
  return response;
}

/**
 * GET /{locale}/auth/callback
 *
 * Point de retour des liens envoyés par Supabase (confirmation d'inscription,
 * réinitialisation de mot de passe, changement d'adresse). Échange le code
 * PKCE (ou vérifie le jeton OTP) puis redirige vers une destination interne
 * validée. Toute erreur renvoie vers la connexion avec un message générique.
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

  const failureUrl = new URL(authPath(locale, "login"), requestUrl.origin);
  failureUrl.searchParams.set("etat", "lien-invalide");

  if (requestUrl.searchParams.has("error")) {
    return noStoreRedirect(failureUrl);
  }

  const code = requestUrl.searchParams.get("code");
  const tokenHash = requestUrl.searchParams.get("token_hash");
  const otpType = requestUrl.searchParams.get("type");

  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return noStoreRedirect(failureUrl);
  }

  try {
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);

      if (error) {
        return noStoreRedirect(failureUrl);
      }
    } else if (tokenHash && otpType && ALLOWED_OTP_TYPES.has(otpType)) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: otpType as "signup" | "invite" | "magiclink" | "recovery" | "email_change" | "email",
      });

      if (error) {
        return noStoreRedirect(failureUrl);
      }
    } else {
      return noStoreRedirect(failureUrl);
    }
  } catch {
    return noStoreRedirect(failureUrl);
  }

  return noStoreRedirect(new URL(nextPath, requestUrl.origin));
}
