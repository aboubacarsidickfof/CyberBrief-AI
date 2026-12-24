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
}: PageProps<"/[locale]/tableau-de-bord/favoris">): Promise<Metadata> {
  const { locale } = await params;
  const { bookmarks } = getDictionary(locale).dashboard;

  return privatePageMetadata(bookmarks.title, bookmarks.description);
}

export default async function Page({
  params,
  searchParams,
}: PageProps<"/[locale]/tableau-de-bord/favoris">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  if (locale !== "fr") {
    redirect(accountPath(locale, "bookmarks"));
  }

  const dict = getDictionary(locale);

  return (
    <DashboardShell locale={locale} dict={dict} current="bookmarks">
      <ReadingList locale={locale} dict={dict} list="bookmarks" searchParams={searchParams} />
    </DashboardShell>
  );
}
