import { createHmac } from "node:crypto";
import { isIPv4, isIPv6 } from "node:net";

/** Cœur de la limitation des abus, sans réseau. */

export type RateRule = { key: string; limit: number; seconds: number };

export type RateLimitStore = {
  /** Compte un essai. Retourne 0 s'il est permis, sinon les secondes à attendre. */
  take: (rules: RateRule[]) => Promise<number>;
  release: (keys: string[]) => Promise<void>;
};

const MINUTE = 60;
const HOUR = 60 * MINUTE;

/** Une adresse IPv6 est ramenée à son réseau /64, attribué à un seul abonné. */
function ipv6Network(address: string): string {
  const [head = "", tail] = address.toLowerCase().split("::");
  const before = head.split(":").filter(Boolean);
  const after = (tail ?? "").split(":").filter(Boolean);
  const missing = Math.max(8 - before.length - after.length, 0);
  const groups = [
    ...before,
    ...Array<string>(tail === undefined ? 0 : missing).fill("0"),
    ...after,
  ];

  return groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":");
}

/** Lit la première adresse de `X-Forwarded-For`. `null` si elle est inconnue. */
export function normalizeIp(value: string | null | undefined): string | null {
  const address = (value?.split(",")[0] ?? "").trim().replace(/^::ffff:(?=[\d.]+$)/i, "");

  if (isIPv4(address)) {
    return address;
  }

  return isIPv6(address) ? ipv6Network(address) : null;
}

function rule(
  secret: string,
  action: string,
  subject: string[],
  limit: number,
  seconds: number,
): RateRule {
  const key = createHmac("sha256", secret)
    .update(JSON.stringify([action, ...subject]))
    .digest("hex");
  return { key, limit, seconds };
}

/*
 * Sans adresse IP, tous les visiteurs partageraient le même compteur et un seul
 * pourrait bloquer les autres : aucune limite n'est alors appliquée.
 */

/** E-mail et adresse combinés : personne ne peut fermer le compte d'un autre. */
export function loginRules(secret: string, ip: string | null, email: string): RateRule[] {
  return ip
    ? [
        rule(secret, "login-account", [ip, email.toLowerCase()], 10, 15 * MINUTE),
        rule(secret, "login", [ip], 50, 15 * MINUTE),
      ]
    : [];
}

export function signUpRules(secret: string, ip: string | null): RateRule[] {
  return ip ? [rule(secret, "sign-up", [ip], 5, HOUR)] : [];
}

export function passwordResetRules(secret: string, ip: string | null): RateRule[] {
  return ip ? [rule(secret, "password-reset", [ip], 5, HOUR)] : [];
}

export function passwordResetEmailRules(secret: string, email: string): RateRule[] {
  return [rule(secret, "password-reset-email", [email.toLowerCase()], 3, HOUR)];
}

/** Confirmation d'adresse : personne ne peut remplir la boîte de quelqu'un d'autre. */
export function accountMailRules(secret: string, email: string): RateRule[] {
  return [rule(secret, "account-mail", [email.toLowerCase()], 5, HOUR)];
}

export function readApiRules(secret: string, ip: string | null): RateRule[] {
  return ip ? [rule(secret, "read-api", [ip], 120, MINUTE)] : [];
}

/** Secondes à attendre, ou 0. Un compteur en panne laisse passer. */
export async function takeRateLimit(
  store: RateLimitStore | null,
  rules: RateRule[],
): Promise<number> {
  if (!store || rules.length === 0) {
    return 0;
  }

  try {
    return await store.take(rules);
  } catch {
    console.error("[rate-limit] counter unavailable");
    return 0;
  }
}

export type LimitedAttempt<T> = { limited: true } | { limited: false; result: T };

/**
 * Compte l'essai avant de le faire, pour qu'une rafale ne dépasse pas la
 * limite, puis le rend si son résultat ne doit pas compter.
 */
export async function attemptWithLimit<T>(
  store: RateLimitStore | null,
  rules: RateRule[],
  run: () => Promise<T>,
  counts: (result: T) => boolean,
): Promise<LimitedAttempt<T>> {
  if ((await takeRateLimit(store, rules)) > 0) {
    return { limited: true };
  }

  let counted = false;

  try {
    const result = await run();
    counted = counts(result);
    return { limited: false, result };
  } finally {
    if (!counted && store && rules.length > 0) {
      await store
        .release(rules.map(({ key }) => key))
        .catch(() => console.error("[rate-limit] attempt not released"));
    }
  }
}
