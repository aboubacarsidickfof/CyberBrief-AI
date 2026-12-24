import "server-only";

import { z } from "zod";

import { formatEnvIssues, optionalString, optionalUrl } from "@/lib/env";

/**
 * Variables d'environnement serveur (secrets).
 *
 * Ce module importe `server-only` : toute tentative d'import depuis un Client
 * Component provoque une erreur de build. Les secrets ne doivent jamais
 * atteindre le navigateur.
 *
 * En Phase 1, toutes les clés sont optionnelles afin que le socle démarre
 * sans configuration. Chaque phase active ses clés via `requireServerEnv()`.
 */

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  // PostgreSQL, accès direct (remplace Supabase)
  DATABASE_URL: optionalString,

  // Comptes : signe les sessions et les liens de confirmation
  AUTH_SECRET: optionalString,

  // Phase 3 — Supabase
  SUPABASE_SECRET_KEY: optionalString,

  // Phase 5 — Fournisseur IA (`openai` par défaut, ou `ollama` local gratuit)
  AI_PROVIDER: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.enum(["openai", "ollama"]).default("openai"),
  ),

  // Phase 5 — OpenAI
  OPENAI_API_KEY: optionalString,
  OPENAI_MODEL: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().min(1).max(80).default("gpt-5-mini"),
  ),
  OPENAI_BASE_URL: optionalUrl,
  OPENAI_TIMEOUT_MS: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.coerce.number().int().positive().max(120_000).default(60_000),
  ),
  OPENAI_MAX_OUTPUT_TOKENS: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.coerce.number().int().positive().max(20_000).default(6_000),
  ),
  OPENAI_MAX_ATTEMPTS: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.coerce.number().int().min(1).max(3).default(2),
  ),
  OPENAI_INPUT_PRICE_PER_MTOK: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.coerce.number().nonnegative().max(1_000).default(0.25),
  ),
  OPENAI_OUTPUT_PRICE_PER_MTOK: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.coerce.number().nonnegative().max(1_000).default(2),
  ),
  OPENAI_MONTHLY_BUDGET_USD: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.coerce.number().positive().max(10_000).default(25),
  ),

  // Phase 5 — Ollama local (gratuit, sans clé API)
  OLLAMA_BASE_URL: optionalUrl,
  OLLAMA_MODEL: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().min(1).max(80).default("qwen3:8b"),
  ),

  // Phase 6 — Automatisation n8n
  AUTOMATION_WEBHOOK_SECRET: optionalString,

  // Phase 9 — Stripe
  STRIPE_SECRET_KEY: optionalString,
  STRIPE_WEBHOOK_SECRET: optionalString,
  STRIPE_PRO_PRODUCT_ID: optionalString,

  // Phase 9 — Resend
  RESEND_API_KEY: optionalString,
  EMAIL_FROM: optionalString,
  VAPID_PUBLIC_KEY: optionalString,
  VAPID_PRIVATE_KEY: optionalString,
  NEWSLETTER_DAILY_LIMIT: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.coerce.number().int().min(1).max(100_000).default(70),
  ),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedServerEnv: ServerEnv | undefined;

/** Retourne les variables serveur validées. */
export function getServerEnv(): ServerEnv {
  if (!cachedServerEnv) {
    const parsed = serverEnvSchema.safeParse({
      NODE_ENV: process.env.NODE_ENV,
      DATABASE_URL: process.env.DATABASE_URL,
      AUTH_SECRET: process.env.AUTH_SECRET,
      SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
      AI_PROVIDER: process.env.AI_PROVIDER,
      OPENAI_API_KEY: process.env.OPENAI_API_KEY,
      OPENAI_MODEL: process.env.OPENAI_MODEL,
      OPENAI_BASE_URL: process.env.OPENAI_BASE_URL,
      OPENAI_TIMEOUT_MS: process.env.OPENAI_TIMEOUT_MS,
      OPENAI_MAX_OUTPUT_TOKENS: process.env.OPENAI_MAX_OUTPUT_TOKENS,
      OPENAI_MAX_ATTEMPTS: process.env.OPENAI_MAX_ATTEMPTS,
      OPENAI_INPUT_PRICE_PER_MTOK: process.env.OPENAI_INPUT_PRICE_PER_MTOK,
      OPENAI_OUTPUT_PRICE_PER_MTOK: process.env.OPENAI_OUTPUT_PRICE_PER_MTOK,
      OPENAI_MONTHLY_BUDGET_USD: process.env.OPENAI_MONTHLY_BUDGET_USD,
      OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL,
      OLLAMA_MODEL: process.env.OLLAMA_MODEL,
      AUTOMATION_WEBHOOK_SECRET: process.env.AUTOMATION_WEBHOOK_SECRET,
      STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
      STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
      STRIPE_PRO_PRODUCT_ID: process.env.STRIPE_PRO_PRODUCT_ID,
      RESEND_API_KEY: process.env.RESEND_API_KEY,
      EMAIL_FROM: process.env.EMAIL_FROM,
      VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
      VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
      NEWSLETTER_DAILY_LIMIT: process.env.NEWSLETTER_DAILY_LIMIT,
    });

    if (!parsed.success) {
      throw new Error(formatEnvIssues("server", parsed.error));
    }

    cachedServerEnv = parsed.data;
  }

  return cachedServerEnv;
}

/**
 * Retourne une variable serveur obligatoire ou lève une erreur explicite.
 * À utiliser au moment où la fonctionnalité a réellement besoin de la clé.
 */
export function requireServerEnv<K extends keyof ServerEnv>(key: K): NonNullable<ServerEnv[K]> {
  const value = getServerEnv()[key];

  if (value === undefined || value === null || value === "") {
    throw new Error(
      `Variable d'environnement manquante : ${String(key)}. ` +
        "Renseignez-la dans .env.local (voir .env.example).",
    );
  }

  return value as NonNullable<ServerEnv[K]>;
}
