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
