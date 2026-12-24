import "server-only";

import { getServerEnv } from "@/lib/env.server";
import type { SupabasePublicConfig } from "@/lib/supabase/config";
import { createVisitorFetch } from "@/server/security/visitor-fetch";

/** L'hébergeur doit écrire lui-même ces en-têtes, comme le fait Vercel. */
export function readForwardedFor(headers: Pick<Headers, "get">): string | null {
  return headers.get("x-forwarded-for") ?? headers.get("x-real-ip");
}

/** À donner à chaque client Supabase qui agit pour un visiteur. */
export function visitorFetch(
  config: SupabasePublicConfig,
  headers: Pick<Headers, "get">,
): typeof fetch {
  return createVisitorFetch({
    ...config,
    secretKey: getServerEnv().SUPABASE_SECRET_KEY,
    forwardedFor: readForwardedFor(headers),
  });
}
