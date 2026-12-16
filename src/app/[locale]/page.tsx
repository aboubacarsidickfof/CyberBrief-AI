import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CategoriesSection } from "@/components/home/categories-section";
import { Hero } from "@/components/home/hero";
import { MethodSection } from "@/components/home/method-section";
import { NewsSection } from "@/components/home/news-section";
import { PlatformSection } from "@/components/home/platform-section";
import { TrustStrip } from "@/components/home/trust-strip";
import { isLocale, localeOpenGraph } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { siteConfig } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);

  return {
    title: { absolute: dict.metadata.title },
    description: dict.metadata.description,
    alternates: {
      canonical: `/${locale}`,
      languages: {
        fr: "/fr",
        en: "/en",
        "x-default": "/fr",
      },
    },
    openGraph: {
      type: "website",
      siteName: siteConfig.name,
      locale: localeOpenGraph[locale],
      title: dict.metadata.title,
      description: dict.metadata.description,
      url: `/${locale}`,
      images: [
        {
          url: "/og-image.png",
          width: 1200,
          height: 630,
          alt: dict.metadata.ogImageAlt,
        },
      ],
    },
  };
}

/**
 * Page d'accueil publique.
 *
 * Les sections décrivent uniquement la plateforme et son fonctionnement réel.
 * Aucune actualité, métrique ou donnée de démonstration n'est affichée :
 * le centre de news présente un état vide explicite tant qu'aucun article
 * issu de sources réelles n'a été validé par un humain.
 */
export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);

  return (
    <main id="main" className="flex flex-1 flex-col">
      <Hero content={dict.home.hero} />
      <TrustStrip items={dict.home.trust} />
      <PlatformSection content={dict.home.platform} />
      <NewsSection content={dict.home.news} />
      <CategoriesSection content={dict.home.categories} />
      <MethodSection content={dict.home.method} />
    </main>
  );
}
