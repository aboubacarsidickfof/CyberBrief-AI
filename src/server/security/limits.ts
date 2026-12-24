import "server-only";

import { headers } from "next/headers";
import type { NextResponse } from "next/server";

import { apiRateLimited } from "@/lib/api/response";
import { getServerEnv } from "@/lib/env.server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

import {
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

/** `service_role` : ces fonctions sont refusées à tous les comptes. */
function createRateLimitStore(): RateLimitStore | null {
  const trusted = createSupabaseAdminClient();

  if (!trusted) {
    return null;
  }

  return {
    async take(rules) {
      const { data, error } = await trusted
        .rpc("take_rate_limit", {
          p_keys: rules.map(({ key }) => key),
          p_limits: rules.map(({ limit }) => limit),
          p_seconds: rules.map(({ seconds }) => seconds),
        })
        .abortSignal(AbortSignal.timeout(TIMEOUT_MS));

      if (error) {
        throw error;
      }

      return data;
    },

    async release(keys) {
      const { error } = await trusted
        .rpc("release_rate_limit", { p_keys: keys })
        .abortSignal(AbortSignal.timeout(TIMEOUT_MS));

      if (error) {
        throw error;
      }
    },
  };
}

/** L'hébergeur doit écrire lui-même cet en-tête, comme le fait Vercel. */
export async function getVisitorIp(): Promise<string | null> {
  const requestHeaders = await headers();
  return normalizeIp(requestHeaders.get("x-forwarded-for") ?? requestHeaders.get("x-real-ip"));
}

const getSecret = () => getServerEnv().SUPABASE_SECRET_KEY ?? "";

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

/** Réponse `429` à renvoyer, ou `null` si la requête est permise. */
export async function limitReadApi(): Promise<NextResponse | null> {
  const rules = readApiRules(getSecret(), await getVisitorIp());
  const seconds = await takeRateLimit(createRateLimitStore(), rules);
  return seconds > 0 ? apiRateLimited(seconds) : null;
}
