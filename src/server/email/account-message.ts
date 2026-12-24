import type { Dictionary } from "@/lib/i18n/types";
import type { Locale } from "@/lib/i18n/config";
import type { AccountMail } from "@/server/auth/accounts";

import { renderEmail, type EmailMessage } from "./layout";

/** Confirmation d'adresse, mot de passe oublié et compte déjà existant. */
export function buildAccountEmail(
  { kind, to, locale, url }: AccountMail,
  dictionaries: Record<Locale, Pick<Dictionary, "emails">>,
): EmailMessage {
  const copy = dictionaries[locale].emails.account[kind];

  return {
    to,
    headers: {},
    ...renderEmail({
      locale,
      subject: copy.subject,
      intro: copy.intro,
      button: { label: copy.button, url },
      reason: copy.reason,
      links: [],
    }),
  };
}
