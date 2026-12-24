import { z } from "zod";

import { locales, type Locale } from "@/lib/i18n/config";

const requestSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  locale: z.enum(locales),
});

/** 32 octets aléatoires en base64url. */
const confirmationTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export function parseNewsletterForm(formData: FormData): { email: string; locale: Locale } | null {
  return requestSchema.safeParse(Object.fromEntries(formData)).data ?? null;
}

export function parseConfirmationToken(value: unknown): string | null {
  return confirmationTokenSchema.safeParse(value).data ?? null;
}
