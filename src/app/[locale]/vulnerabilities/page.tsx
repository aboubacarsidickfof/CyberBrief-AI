import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import {
  vulnerabilitiesPageMetadata,
  VulnerabilitiesPageView,
} from "@/components/content/vulnerability-views";
import { vulnerabilitiesPath } from "@/lib/content/paths";
import { isLocale } from "@/lib/i18n/config";
import type { SearchParamsRecord } from "@/lib/validation/content";

type VulnerabilitiesRouteProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParamsRecord>;
};

export async function generateMetadata({
  params,
}: Pick<VulnerabilitiesRouteProps, "params">): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  return vulnerabilitiesPageMetadata(locale);
}

export default async function VulnerabilitiesPage({
  params,
  searchParams,
}: VulnerabilitiesRouteProps) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  if (locale !== "en") {
    redirect(vulnerabilitiesPath(locale));
  }

  return <VulnerabilitiesPageView locale={locale} searchParams={searchParams} />;
}
