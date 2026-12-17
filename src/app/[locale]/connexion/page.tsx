import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { AuthPage } from "@/components/auth/auth-page";
import { LoginContent } from "@/components/auth/auth-content";
import { authPath } from "@/lib/auth/paths";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/connexion">): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);
  return privatePageMetadata(dict.auth.login.title, dict.auth.login.subtitle);
}

export default async function ConnexionPage({
  params,
  searchParams,
}: PageProps<"/[locale]/connexion">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  // Slug français uniquement : /en/connexion redirige vers /en/login.
  if (locale !== "fr") {
    redirect(authPath(locale, "login"));
  }

  const dict = getDictionary(locale);

  return (
    <AuthPage
      locale={locale}
      copy={dict.auth.login}
      backHomeLabel={dict.auth.common.backHome}
      loadingLabel={dict.auth.common.loading}
    >
      <LoginContent
        locale={locale}
        searchParams={searchParams}
        messages={dict.auth}
        unavailable={!isSupabaseConfigured()}
      />
    </AuthPage>
  );
}
