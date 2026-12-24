import { normalizeIp } from "./rate-limit";

/**
 * Transmet l'adresse du visiteur à Supabase Auth, qui compte sinon tous les
 * visiteurs du site ensemble, sous l'adresse du serveur.
 *
 * Supabase ne lit `Sb-Forwarded-For` qu'avec une clé `sb_secret_…`. Elle est
 * donc utilisée, mais uniquement sur les appels ci-dessous : donnée au client
 * entier, elle contournerait la RLS pour tout visiteur sans session.
 */
const LIMITED_CALLS = new Set([
  "POST /auth/v1/token",
  "POST /auth/v1/signup",
  "POST /auth/v1/recover",
  "POST /auth/v1/verify",
  "PUT /auth/v1/user",
]);

export type VisitorFetchOptions = {
  url: string;
  publishableKey: string;
  secretKey: string | undefined;
  /** `X-Forwarded-For`, écrit par l'hébergeur. */
  forwardedFor: string | null;
  fetch?: typeof fetch;
};

/** Une IPv6 est réduite à son réseau /64, comme pour nos propres limites. */
export function forwardableIp(forwardedFor: string | null): string | null {
  const ip = normalizeIp(forwardedFor);
  return ip?.includes(":") ? `${ip}::` : ip;
}

export function createVisitorFetch({
  url,
  publishableKey,
  secretKey,
  forwardedFor,
  fetch: send = fetch,
}: VisitorFetchOptions): typeof fetch {
  const ip = forwardableIp(forwardedFor);

  // Les anciennes clés `service_role` ne sont pas acceptées par Supabase ici.
  if (!ip || !secretKey?.startsWith("sb_secret_")) {
    return send;
  }

  const { origin } = new URL(url);

  return (input, init) => {
    if (input instanceof Request) {
      return send(input, init);
    }

    const target = new URL(input);
    const call = `${init?.method ?? "GET"} ${target.pathname}`;

    if (target.origin !== origin || !LIMITED_CALLS.has(call)) {
      return send(input, init);
    }

    const headers = new Headers(init?.headers);
    headers.set("Sb-Forwarded-For", ip);
    headers.set("apikey", secretKey);

    // Le jeton d'un lecteur connecté reste en place.
    if (headers.get("Authorization") === `Bearer ${publishableKey}`) {
      headers.set("Authorization", `Bearer ${secretKey}`);
    }

    return send(input, { ...init, headers });
  };
}
