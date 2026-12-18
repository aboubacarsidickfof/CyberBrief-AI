import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { SearchPageView, searchPageMetadata } from "@/components/content/search-views";
import { searchPath } from "@/lib/content/paths";
import { isLocale } from "@/lib/i18n/config";
import type { SearchParamsRecord } from "@/lib/validation/content";

type SearchRouteProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParamsRecord>;
};

export async function generateMetadata({
  params,
}: Pick<SearchRouteProps, "params">): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  return searchPageMetadata(locale);
}

export default async function SearchPage({ params, searchParams }: SearchRouteProps) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  if (locale !== "en") {
    redirect(searchPath(locale));
  }

  return <SearchPageView locale={locale} searchParams={searchParams} />;
}
