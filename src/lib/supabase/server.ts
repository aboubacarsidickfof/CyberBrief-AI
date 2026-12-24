import "server-only";

import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { io } from "next/cache";
import { cookies, headers } from "next/headers";

import { getSupabaseCookieOptions, getSupabasePublicConfig } from "@/lib/supabase/config";
import { visitorFetch } from "@/lib/supabase/visitor";
import type { Database } from "@/types/database";

/**
 * Client Supabase côté serveur (Server Components, Server Actions, Route
 * Handlers), lié aux cookies de la requête courante.
 *
 * Un nouveau client est créé à chaque requête : ne jamais le mettre en cache
 * ni le partager entre requêtes. `setAll` peut échouer dans un Server
 * Component (cookies en lecture seule) ; le proxy rafraîchit la session en
 * amont dans ce cas.
 *
 * Retourne `null` si Supabase n'est pas configuré.
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient<Database> | null> {
  const config = getSupabasePublicConfig();

  if (!config) {
    return null;
  }

  const cookieStore = await cookies();

  // Pendant un préchargement, Next.js fournit les cookies mais refuse l'heure
  // courante, que Supabase lit pour dater la session : `io()` arrête le
  // pré-rendu ici. Sans effet pendant une vraie requête.
  await io();

  return createServerClient<Database>(config.url, config.publishableKey, {
    cookieOptions: getSupabaseCookieOptions(),
    global: { fetch: visitorFetch(config, await headers()) },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Appelé depuis un Server Component : les cookies sont en lecture
          // seule. Le proxy a déjà rafraîchi la session pour cette requête.
        }
      },
    },
  });
}
