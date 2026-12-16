import { z } from "zod";

/**
 * Variables d'environnement publiques (préfixe NEXT_PUBLIC_).
 *
 * Ce module est sûr à importer depuis le navigateur : il ne contient aucun
 * secret. Les secrets serveur sont validés séparément dans `env.server.ts`.
 */

export const DEFAULT_APP_URL = "http://localhost:3000";

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

/** Chaîne optionnelle : une valeur vide dans `.env` équivaut à « non définie ». */
export const optionalString = z.preprocess(emptyToUndefined, z.string().trim().min(1).optional());

/** URL optionnelle : une valeur vide dans `.env` équivaut à « non définie ». */
export const optionalUrl = z.preprocess(emptyToUndefined, z.url().optional());

const clientEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: optionalUrl.transform((value) =>
    (value ?? DEFAULT_APP_URL).replace(/\/+$/, ""),
  ),
  NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optionalString,
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: optionalString,
});

export type ClientEnv = z.infer<typeof clientEnvSchema>;

export function formatEnvIssues(scope: string, error: z.ZodError): string {
  const details = error.issues
    .map((issue) => `  - ${issue.path.join(".") || "(racine)"}: ${issue.message}`)
    .join("\n");

  return `[env:${scope}] Variables d'environnement invalides :\n${details}`;
}

let cachedClientEnv: ClientEnv | undefined;

/**
 * Retourne les variables publiques validées.
 * Lève une erreur explicite si une variable publique est mal formée.
 */
export function getClientEnv(): ClientEnv {
  if (!cachedClientEnv) {
    // Les accès littéraux sont requis pour l'inlining par Next.js côté client.
    const parsed = clientEnvSchema.safeParse({
      NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY,
    });

    if (!parsed.success) {
      throw new Error(formatEnvIssues("client", parsed.error));
    }

    cachedClientEnv = parsed.data;
  }

  return cachedClientEnv;
}
