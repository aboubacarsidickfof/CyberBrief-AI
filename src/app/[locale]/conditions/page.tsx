import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { legalPageMetadata, LegalPageView } from "@/components/legal/legal-view";
import { contentPath } from "@/lib/content/paths";
import { isLocale } from "@/lib/i18n/config";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/conditions">): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  return legalPageMetadata(locale, "terms");
}

export default async function ConditionsPage({ params }: PageProps<"/[locale]/conditions">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  if (locale !== "fr") {
    redirect(contentPath(locale, "terms"));
  }

  return <LegalPageView locale={locale} page="terms" />;
}
