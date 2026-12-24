import { NextResponse, type NextRequest } from "next/server";

import { unsubscribePath } from "@/lib/content/paths";
import { getClientEnv } from "@/lib/env";
import { defaultLocale, isLocale } from "@/lib/i18n/config";
import { parseEmailList, parseUnsubscribeToken } from "@/lib/validation/emails";
import { unsubscribe } from "@/server/email/store";

/**
 * /api/v1/email/unsubscribe?token=…
 *
 * Adresse de l'en-tête `List-Unsubscribe` (RFC 8058). POST désinscrit sans
 * connexion ; GET renvoie vers la page de confirmation, car les antivirus
 * ouvrent les liens des e-mails.
 */
export async function POST(request: NextRequest) {
  const list = parseEmailList(request.nextUrl.searchParams.get("list"));
  const token = parseUnsubscribeToken(request.nextUrl.searchParams.get("token"));
  const result = token ? await unsubscribe(token, list) : "unknown_token";

  // Un jeton inconnu reçoit la même réponse qu'un jeton valide.
  return new NextResponse(null, {
    status: result === "unavailable" ? 503 : 200,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: NextRequest) {
  const lang = request.nextUrl.searchParams.get("lang") ?? "";
  const token = parseUnsubscribeToken(request.nextUrl.searchParams.get("token"));
  const list = parseEmailList(request.nextUrl.searchParams.get("list"));
  const query = `token=${token}${list === "newsletter" ? "&list=newsletter" : ""}`;
  const path = unsubscribePath(isLocale(lang) ? lang : defaultLocale);

  return NextResponse.redirect(
    `${getClientEnv().NEXT_PUBLIC_APP_URL}${path}${token ? `?${query}` : ""}`,
  );
}
