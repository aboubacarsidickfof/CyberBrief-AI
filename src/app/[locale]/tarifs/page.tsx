import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { pricingPageMetadata, PricingPageView } from "@/components/billing/pricing-view";
import { pricingPath } from "@/lib/content/paths";
import { isLocale } from "@/lib/i18n/config";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/tarifs">): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  return pricingPageMetadata(locale);
}

export default async function TarifsPage({ params }: PageProps<"/[locale]/tarifs">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  if (locale !== "fr") {
    redirect(pricingPath(locale));
  }

  return <PricingPageView locale={locale} />;
}
