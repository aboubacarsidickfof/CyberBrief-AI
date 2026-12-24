import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { Notifications } from "@/components/dashboard/notifications";
import { DashboardShell } from "@/components/dashboard/shell";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { accountPath } from "@/lib/auth/paths";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/tableau-de-bord/notifications">): Promise<Metadata> {
  const { locale } = await params;

  return privatePageMetadata(getDictionary(locale).dashboard.notifications.title);
}

export default async function Page({
  params,
  searchParams,
}: PageProps<"/[locale]/tableau-de-bord/notifications">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  if (locale !== "fr") {
    redirect(accountPath(locale, "notifications"));
  }

  const dict = getDictionary(locale);

  return (
    <DashboardShell locale={locale} dict={dict} current="notifications">
      <Notifications locale={locale} dict={dict} searchParams={searchParams} />
    </DashboardShell>
  );
}
