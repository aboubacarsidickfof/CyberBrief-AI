import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { legalPageMetadata, LegalPageView } from "@/components/legal/legal-view";
import { contentPath } from "@/lib/content/paths";
import { isLocale } from "@/lib/i18n/config";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/mentions-legales">): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  return legalPageMetadata(locale, "legalNotice");
}

export default async function MentionsLegalesPage({
  params,
}: PageProps<"/[locale]/mentions-legales">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  if (locale !== "fr") {
    redirect(contentPath(locale, "legalNotice"));
  }

  return <LegalPageView locale={locale} page="legalNotice" />;
}
