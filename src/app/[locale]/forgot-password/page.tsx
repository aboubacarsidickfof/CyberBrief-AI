import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { AuthPage } from "@/components/auth/auth-page";
import { ForgotPasswordContent } from "@/components/auth/auth-content";
import { authPath } from "@/lib/auth/paths";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/forgot-password">): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);
  return privatePageMetadata(
    dict.auth.forgotPassword.title,
    dict.auth.forgotPassword.subtitle,
  );
}

export default async function ForgotPasswordPage({
  params,
}: PageProps<"/[locale]/forgot-password">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  // Slug anglais uniquement : /fr/forgot-password -> /fr/mot-de-passe-oublie.
  if (locale !== "en") {
    redirect(authPath(locale, "forgotPassword"));
  }

  const dict = getDictionary(locale);

  return (
    <AuthPage
      locale={locale}
      copy={dict.auth.forgotPassword}
      backHomeLabel={dict.auth.common.backHome}
      loadingLabel={dict.auth.common.loading}
    >
      <ForgotPasswordContent
        locale={locale}
        messages={dict.auth}
        unavailable={!isSupabaseConfigured()}
      />
    </AuthPage>
  );
}
