import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { pricingPageMetadata, PricingPageView } from "@/components/billing/pricing-view";
import { pricingPath } from "@/lib/content/paths";
import { isLocale } from "@/lib/i18n/config";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/pricing">): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  return pricingPageMetadata(locale);
}

export default async function PricingPage({ params }: PageProps<"/[locale]/pricing">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  if (locale !== "en") {
    redirect(pricingPath(locale));
  }

  return <PricingPageView locale={locale} />;
}
