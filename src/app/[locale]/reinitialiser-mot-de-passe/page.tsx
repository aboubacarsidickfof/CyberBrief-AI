import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { AuthPage } from "@/components/auth/auth-page";
import { ResetPasswordContent } from "@/components/auth/auth-content";
import { authPath } from "@/lib/auth/paths";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { isAuthConfigured } from "@/server/auth";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/reinitialiser-mot-de-passe">): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);
  return privatePageMetadata(dict.auth.resetPassword.title, dict.auth.resetPassword.subtitle);
}

export default async function ReinitialiserMotDePassePage({
  params,
  searchParams,
}: PageProps<"/[locale]/reinitialiser-mot-de-passe">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  // Slug français uniquement : /en/reinitialiser-mot-de-passe -> /en/reset-password.
  if (locale !== "fr") {
    redirect(authPath(locale, "resetPassword"));
  }

  const dict = getDictionary(locale);

  return (
    <AuthPage
      locale={locale}
      copy={dict.auth.resetPassword}
      backHomeLabel={dict.auth.common.backHome}
      loadingLabel={dict.auth.common.loading}
    >
      <ResetPasswordContent
        locale={locale}
        searchParams={searchParams}
        messages={dict.auth}
        unavailable={!isAuthConfigured()}
      />
    </AuthPage>
  );
}
