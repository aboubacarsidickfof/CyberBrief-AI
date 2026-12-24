import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { AccountSettings } from "@/components/dashboard/account-settings";
import { DashboardShell } from "@/components/dashboard/shell";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { accountPath } from "@/lib/auth/paths";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/tableau-de-bord/reglages">): Promise<Metadata> {
  const { locale } = await params;

  return privatePageMetadata(getDictionary(locale).dashboard.settings.title);
}

export default async function Page({
  params,
  searchParams,
}: PageProps<"/[locale]/tableau-de-bord/reglages">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  if (locale !== "fr") {
    redirect(accountPath(locale, "settings"));
  }

  const dict = getDictionary(locale);

  return (
    <DashboardShell locale={locale} dict={dict} current="settings">
      <AccountSettings locale={locale} dict={dict} searchParams={searchParams} />
    </DashboardShell>
  );
}
