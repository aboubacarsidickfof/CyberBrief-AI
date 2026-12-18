import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { newsPath } from "@/lib/content/paths";
import { isLocale } from "@/lib/i18n/config";
import type { SearchParamsRecord } from "@/lib/validation/content";

import { NewsPageView, newsPageMetadata } from "@/components/content/news-views";

type NewsRouteProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParamsRecord>;
};

export async function generateMetadata({
  params,
}: Pick<NewsRouteProps, "params">): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  return newsPageMetadata(locale);
}

export default async function ActualitesPage({ params, searchParams }: NewsRouteProps) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  if (locale !== "fr") {
    redirect(newsPath(locale));
  }

  return <NewsPageView locale={locale} searchParams={searchParams} />;
}
