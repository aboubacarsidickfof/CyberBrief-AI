import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { legalPageMetadata, LegalPageView } from "@/components/legal/legal-view";
import { contentPath } from "@/lib/content/paths";
import { isLocale } from "@/lib/i18n/config";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/privacy">): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  return legalPageMetadata(locale, "privacy");
}

export default async function PrivacyPage({ params }: PageProps<"/[locale]/privacy">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  if (locale !== "en") {
    redirect(contentPath(locale, "privacy"));
  }

  return <LegalPageView locale={locale} page="privacy" />;
}
