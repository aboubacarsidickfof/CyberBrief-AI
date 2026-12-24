import "server-only";

import { sql } from "kysely";
import { headers } from "next/headers";
import type { NextResponse } from "next/server";

import { apiRateLimited } from "@/lib/api/response";
import { getServerEnv } from "@/lib/env.server";
import { getDatabase, type Tx } from "@/server/db";

import {
  accountMailRules,
  attemptWithLimit,
  loginRules,
  normalizeIp,
  passwordResetEmailRules,
  passwordResetRules,
  readApiRules,
  signUpRules,
  takeRateLimit,
  type LimitedAttempt,
  type RateLimitStore,
} from "./rate-limit";

/** Au-delà, le compteur est tenu pour en panne : il ne doit pas ralentir le site. */
const TIMEOUT_MS = 2_000;

/** Une base injoignable ne doit pas faire attendre plus longtemps que `TIMEOUT_MS`. */
async function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;

  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("rate limit timeout")), TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** `service_role` : ces fonctions sont refusées à tous les comptes. */
function createRateLimitStore(): RateLimitStore | null {
  const database = getDatabase();

  if (!database) {
    return null;
  }

  const call = <T>(run: (tx: Tx) => Promise<T>) => withTimeout(database.asService(run));

  return {
    take: (rules) =>
      call(async (tx) => {
        const { rows } = await sql<{ seconds: number }>`
          select public.take_rate_limit(
            ${rules.map(({ key }) => key)}::text[],
            ${rules.map(({ limit }) => limit)}::int[],
            ${rules.map(({ seconds }) => seconds)}::int[]
          ) as seconds`.execute(tx);
        return rows[0]!.seconds;
      }),

    release: (keys) =>
      call(async (tx) => {
        await sql`select public.release_rate_limit(${keys}::text[])`.execute(tx);
      }),
  };
}

/** L'hébergeur doit écrire lui-même ces en-têtes, comme le fait Vercel. */
export async function getVisitorIp(): Promise<string | null> {
  const list = await headers();
  return normalizeIp(list.get("x-forwarded-for") ?? list.get("x-real-ip"));
}

const getSecret = () => getServerEnv().AUTH_SECRET ?? "";

export async function limitLogin<T>(
  email: string,
  run: () => Promise<T>,
  isWrongPassword: (result: T) => boolean,
): Promise<LimitedAttempt<T>> {
  const rules = loginRules(getSecret(), await getVisitorIp(), email);
  return attemptWithLimit(createRateLimitStore(), rules, run, isWrongPassword);
}

export async function limitSignUp<T>(
  run: () => Promise<T>,
  isAccepted: (result: T) => boolean,
): Promise<LimitedAttempt<T>> {
  const rules = signUpRules(getSecret(), await getVisitorIp());
  return attemptWithLimit(createRateLimitStore(), rules, run, isAccepted);
}

/**
 * `limited` : ce visiteur en demande trop. `skip` : cet e-mail en a déjà reçu
 * assez ; le visiteur ne doit pas voir la différence avec `send`.
 */
export async function limitPasswordReset(email: string): Promise<"send" | "skip" | "limited"> {
  const store = createRateLimitStore();
  const secret = getSecret();

  if ((await takeRateLimit(store, passwordResetRules(secret, await getVisitorIp()))) > 0) {
    return "limited";
  }

  return (await takeRateLimit(store, passwordResetEmailRules(secret, email))) > 0 ? "skip" : "send";
}

/** Faux : ce destinataire a déjà reçu assez d'e-mails de confirmation. */
export async function allowAccountMail(email: string): Promise<boolean> {
  return (await takeRateLimit(createRateLimitStore(), accountMailRules(getSecret(), email))) === 0;
}

/** Réponse `429` à renvoyer, ou `null` si la requête est permise. */
export async function limitReadApi(): Promise<NextResponse | null> {
  const rules = readApiRules(getSecret(), await getVisitorIp());
  const seconds = await takeRateLimit(createRateLimitStore(), rules);
  return seconds > 0 ? apiRateLimited(seconds) : null;
}
