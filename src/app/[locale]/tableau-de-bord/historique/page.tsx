import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { ReadingList } from "@/components/dashboard/reading-list";
import { DashboardShell } from "@/components/dashboard/shell";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { accountPath } from "@/lib/auth/paths";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/tableau-de-bord/historique">): Promise<Metadata> {
  const { locale } = await params;
  const { history } = getDictionary(locale).dashboard;

  return privatePageMetadata(history.title, history.description);
}

export default async function Page({
  params,
  searchParams,
}: PageProps<"/[locale]/tableau-de-bord/historique">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  if (locale !== "fr") {
    redirect(accountPath(locale, "history"));
  }

  const dict = getDictionary(locale);

  return (
    <DashboardShell locale={locale} dict={dict} current="history">
      <ReadingList locale={locale} dict={dict} list="history" searchParams={searchParams} />
    </DashboardShell>
  );
}
