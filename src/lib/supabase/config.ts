import type { CookieOptions } from "@supabase/ssr";

import { getClientEnv } from "@/lib/env";

/**
 * Configuration publique Supabase (URL + clé publiable).
 *
 * Module sûr côté navigateur : aucune clé secrète ici. Retourne `null` tant
 * que les variables publiques ne sont pas renseignées, ce qui permet à
 * l'application de démarrer et de se construire sans backend configuré.
 */
export type SupabasePublicConfig = {
  url: string;
  publishableKey: string;
};

export function getSupabasePublicConfig(): SupabasePublicConfig | null {
  const env = getClientEnv();

  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return null;
  }

  return {
    url: env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, ""),
    publishableKey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };
}

export function isSupabaseConfigured(): boolean {
  return getSupabasePublicConfig() !== null;
}

/**
 * Options des cookies de session Supabase (`@supabase/ssr`).
 *
 * - `httpOnly` : le jeton de session n'est jamais exposé au JavaScript du
 *   navigateur (protection contre le vol de session par XSS). Toute lecture
 *   d'identité passe par le serveur (DAL) ; aucun `createBrowserClient` n'est
 *   utilisé pour l'authentification.
 * - `secure` : activé dès que l'URL publique du site est en HTTPS.
 * - `sameSite: "lax"` : le cookie accompagne la navigation de retour depuis
 *   les liens d'e-mail (callback OAuth/OTP) sans être envoyé sur les
 *   requêtes cross-site non navigationales.
 */
export function getSupabaseCookieOptions(): CookieOptions {
  return {
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    secure: getClientEnv().NEXT_PUBLIC_APP_URL.startsWith("https://"),
  };
}
