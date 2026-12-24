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
}: PageProps<"/[locale]/reset-password">): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);
  return privatePageMetadata(dict.auth.resetPassword.title, dict.auth.resetPassword.subtitle);
}

export default async function ResetPasswordPage({
  params,
  searchParams,
}: PageProps<"/[locale]/reset-password">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  // Slug anglais uniquement : /fr/reset-password -> /fr/reinitialiser-mot-de-passe.
  if (locale !== "en") {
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
