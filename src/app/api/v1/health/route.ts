import { connection, NextResponse } from "next/server";

import { siteConfig } from "@/lib/site";

/**
 * GET /api/v1/health
 *
 * Sonde de disponibilité pour la supervision (uptime checks, Vercel, n8n).
 * Exécutée à chaque requête ; ne dépend d'aucun service externe en Phase 1.
 */
export async function GET() {
  await connection();

  return NextResponse.json(
    {
      status: "ok",
      service: siteConfig.name,
      version: siteConfig.version,
      timestamp: new Date().toISOString(),
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
