import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { AuthPage } from "@/components/auth/auth-page";
import { SignUpContent } from "@/components/auth/auth-content";
import { authPath } from "@/lib/auth/paths";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/inscription">): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);
  return privatePageMetadata(dict.auth.signup.title, dict.auth.signup.subtitle);
}

export default async function InscriptionPage({
  params,
  searchParams,
}: PageProps<"/[locale]/inscription">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  // Slug français uniquement : /en/inscription redirige vers /en/signup.
  if (locale !== "fr") {
    redirect(authPath(locale, "signup"));
  }

  const dict = getDictionary(locale);

  return (
    <AuthPage
      locale={locale}
      copy={dict.auth.signup}
      backHomeLabel={dict.auth.common.backHome}
      loadingLabel={dict.auth.common.loading}
    >
      <SignUpContent
        locale={locale}
        searchParams={searchParams}
        messages={dict.auth}
        unavailable={!isSupabaseConfigured()}
      />
    </AuthPage>
  );
}
