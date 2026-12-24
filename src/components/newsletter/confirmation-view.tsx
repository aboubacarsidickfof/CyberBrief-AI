import "server-only";

import { AuthPage } from "@/components/auth/auth-page";
import { FormAlert } from "@/components/auth/form-alert";
import type { Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import type { Dictionary } from "@/lib/i18n/types";
import { parseConfirmationToken } from "@/lib/validation/newsletter";

import { ConfirmationForm } from "./confirmation-form";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Page ouverte depuis l'e-mail de confirmation. L'ouvrir ne confirme pas. */
export function NewsletterConfirmationView({
  locale,
  searchParams,
}: {
  locale: Locale;
  searchParams: SearchParams;
}) {
  const dict = getDictionary(locale);
  const copy = dict.newsletter.confirmation;

  return (
    <AuthPage
      locale={locale}
      copy={copy}
      backHomeLabel={dict.common.backHome}
      loadingLabel={copy.loading}
    >
      <ConfirmationContent copy={copy} searchParams={searchParams} />
    </AuthPage>
  );
}

async function ConfirmationContent({
  copy,
  searchParams,
}: {
  copy: Dictionary["newsletter"]["confirmation"];
  searchParams: SearchParams;
}) {
  const token = parseConfirmationToken((await searchParams).token);

  return token ? (
    <ConfirmationForm token={token} copy={copy} />
  ) : (
    <FormAlert tone="error">{copy.errors.unknown_token}</FormAlert>
  );
}
