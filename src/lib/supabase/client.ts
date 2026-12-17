import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getSupabasePublicConfig } from "@/lib/supabase/config";
import type { Database } from "@/types/database";

let browserClient: SupabaseClient<Database> | undefined;

/**
 * Client Supabase pour les Client Components.
 *
 * Instance unique par onglet, session persistée dans les cookies gérés par
 * `@supabase/ssr` (partagée avec le rendu serveur). Retourne `null` si les
 * variables publiques Supabase ne sont pas configurées.
 */
export function getSupabaseBrowserClient(): SupabaseClient<Database> | null {
  const config = getSupabasePublicConfig();

  if (!config) {
    return null;
  }

  if (!browserClient) {
    browserClient = createBrowserClient<Database>(config.url, config.publishableKey);
  }

  return browserClient;
}
