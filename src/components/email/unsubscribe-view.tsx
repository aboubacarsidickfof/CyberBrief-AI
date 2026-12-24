import "server-only";

import Link from "next/link";

import { AuthPage } from "@/components/auth/auth-page";
import { FormAlert } from "@/components/auth/form-alert";
import { linkClassName } from "@/components/auth/form-styles";
import { accountPath } from "@/lib/auth/paths";
import type { Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import type { Dictionary } from "@/lib/i18n/types";
import { parseEmailList, parseUnsubscribeToken } from "@/lib/validation/emails";

import { UnsubscribeForm } from "./unsubscribe-form";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Page ouverte depuis un e-mail, sans connexion. L'ouvrir ne désinscrit pas. */
export function UnsubscribeView({
  locale,
  searchParams,
}: {
  locale: Locale;
  searchParams: SearchParams;
}) {
  const dict = getDictionary(locale);
  const copy = dict.unsubscribe;

  return (
    <AuthPage
      locale={locale}
      copy={copy}
      backHomeLabel={dict.common.backHome}
      loadingLabel={copy.loading}
    >
      <UnsubscribeContent locale={locale} copy={copy} searchParams={searchParams} />
    </AuthPage>
  );
}

async function UnsubscribeContent({
  locale,
  copy,
  searchParams,
}: {
  locale: Locale;
  copy: Dictionary["unsubscribe"];
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const token = parseUnsubscribeToken(params.token);
  const list = parseEmailList(params.list);

  return (
    <>
      {token ? (
        <UnsubscribeForm token={token} list={list} copy={copy} />
      ) : (
        <FormAlert tone="error">{copy.errors.unknown_token}</FormAlert>
      )}
      {list === "alerts" ? (
        <p className="text-muted mt-5 text-sm">
          <Link href={accountPath(locale, "alerts")} className={linkClassName}>
            {copy.settings}
          </Link>
        </p>
      ) : null}
    </>
  );
}
