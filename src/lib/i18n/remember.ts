import "server-only";

import { cookies } from "next/headers";

import { getSiteUrl } from "@/lib/site";

import { LOCALE_COOKIE_NAME, type Locale } from "./config";

const ONE_YEAR = 365 * 24 * 60 * 60;

/** Langue des adresses sans préfixe sur cet appareil. Server Action uniquement. */
export async function rememberLocale(locale: Locale): Promise<void> {
  (await cookies()).set(LOCALE_COOKIE_NAME, locale, {
    path: "/",
    maxAge: ONE_YEAR,
    sameSite: "lax",
    httpOnly: true,
    secure: getSiteUrl().startsWith("https://"),
  });
}
