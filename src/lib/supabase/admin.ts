import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { getServerEnv } from "@/lib/env.server";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import type { Database } from "@/types/database";

/**
 * Client Supabase administrateur (`service_role` / clé secrète).
 *
 * Réservé aux traitements serveur de confiance : webhooks signés (Stripe,
 * n8n), tâches d'ingestion et scripts d'administration. Il contourne la RLS :
 * ne jamais l'exposer au navigateur ni l'utiliser pour répondre directement à
 * une requête utilisateur sans vérification d'autorisation préalable.
 *
 * Retourne `null` si la configuration n'est pas complète.
 */
export function createSupabaseAdminClient(): SupabaseClient<Database> | null {
  const config = getSupabasePublicConfig();

  if (!config) {
    return null;
  }

  const secretKey = getServerEnv().SUPABASE_SECRET_KEY;

  if (!secretKey) {
    return null;
  }

  return createClient<Database>(config.url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
