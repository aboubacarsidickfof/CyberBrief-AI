import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { UnsubscribeView } from "@/components/email/unsubscribe-view";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { unsubscribePath } from "@/lib/content/paths";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/unsubscribe">): Promise<Metadata> {
  const { locale } = await params;

  return privatePageMetadata(getDictionary(locale).unsubscribe.title);
}

export default async function Page({ params, searchParams }: PageProps<"/[locale]/unsubscribe">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  if (locale !== "en") {
    redirect(unsubscribePath(locale));
  }

  return <UnsubscribeView locale={locale} searchParams={searchParams} />;
}
