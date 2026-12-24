import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { NewsletterConfirmationView } from "@/components/newsletter/confirmation-view";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { newsletterConfirmPath } from "@/lib/content/paths";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/confirmer-newsletter">): Promise<Metadata> {
  const { locale } = await params;

  return privatePageMetadata(getDictionary(locale).newsletter.confirmation.title);
}

export default async function Page({
  params,
  searchParams,
}: PageProps<"/[locale]/confirmer-newsletter">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  if (locale !== "fr") {
    redirect(newsletterConfirmPath(locale));
  }

  return <NewsletterConfirmationView locale={locale} searchParams={searchParams} />;
}
