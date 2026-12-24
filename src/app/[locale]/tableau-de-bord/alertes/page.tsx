import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { Alerts } from "@/components/dashboard/alerts";
import { DashboardShell } from "@/components/dashboard/shell";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { accountPath } from "@/lib/auth/paths";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/tableau-de-bord/alertes">): Promise<Metadata> {
  const { locale } = await params;

  return privatePageMetadata(getDictionary(locale).dashboard.alerts.title);
}

export default async function Page({ params }: PageProps<"/[locale]/tableau-de-bord/alertes">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  if (locale !== "fr") {
    redirect(accountPath(locale, "alerts"));
  }

  const dict = getDictionary(locale);

  return (
    <DashboardShell locale={locale} dict={dict} current="alerts">
      <Alerts locale={locale} dict={dict} />
    </DashboardShell>
  );
}
