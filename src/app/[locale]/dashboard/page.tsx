import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { DashboardContent } from "@/components/dashboard/dashboard-content";
import { DashboardShell } from "@/components/dashboard/shell";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { authPath } from "@/lib/auth/paths";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/dashboard">): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);
  return privatePageMetadata(dict.dashboard.metadataTitle, dict.dashboard.subtitle);
}

export default async function DashboardPage({ params }: PageProps<"/[locale]/dashboard">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  // Slug anglais uniquement : /fr/dashboard -> /fr/tableau-de-bord.
  if (locale !== "en") {
    redirect(authPath(locale, "dashboard"));
  }

  const dict = getDictionary(locale);

  return (
    <DashboardShell locale={locale} dict={dict} current="overview">
      <DashboardContent locale={locale} dict={dict} />
    </DashboardShell>
  );
}
