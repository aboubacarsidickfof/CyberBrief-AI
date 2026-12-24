import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { CategoryFeed } from "@/components/dashboard/category-feed";
import { DashboardShell } from "@/components/dashboard/shell";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { accountPath } from "@/lib/auth/paths";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/tableau-de-bord/ma-veille">): Promise<Metadata> {
  const { locale } = await params;

  return privatePageMetadata(getDictionary(locale).dashboard.feed.title);
}

export default async function Page({
  params,
  searchParams,
}: PageProps<"/[locale]/tableau-de-bord/ma-veille">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  if (locale !== "fr") {
    redirect(accountPath(locale, "feed"));
  }

  const dict = getDictionary(locale);

  return (
    <DashboardShell locale={locale} dict={dict} current="feed">
      <CategoryFeed locale={locale} dict={dict} searchParams={searchParams} />
    </DashboardShell>
  );
}
