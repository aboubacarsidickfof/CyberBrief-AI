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
}: PageProps<"/[locale]/tableau-de-bord">): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);
  return privatePageMetadata(dict.dashboard.metadataTitle, dict.dashboard.subtitle);
}

export default async function TableauDeBordPage({
  params,
}: PageProps<"/[locale]/tableau-de-bord">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  // Slug français uniquement : /en/tableau-de-bord -> /en/dashboard.
  if (locale !== "fr") {
    redirect(authPath(locale, "dashboard"));
  }

  const dict = getDictionary(locale);

  return (
    <DashboardShell locale={locale} dict={dict} current="overview">
      <DashboardContent locale={locale} dict={dict} />
    </DashboardShell>
  );
}
