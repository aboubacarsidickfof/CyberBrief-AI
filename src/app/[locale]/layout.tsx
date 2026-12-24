import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { HeaderAuth, type HeaderAuthLabels } from "@/components/auth/header-auth";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader, type NavItem } from "@/components/layout/site-header";
import { ServiceWorkerRegistration } from "@/components/pwa/service-worker-registration";
import { categoriesPath, newsPath, searchPath, vulnerabilitiesPath } from "@/lib/content/paths";
import { isLocale, localeOpenGraph, locales, localizedPath } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { getSiteUrl, siteConfig } from "@/lib/site";

import "../globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/** Pré-génère les routes statiques pour chaque langue supportée. */
export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

/** Couleur de thème et schéma de couleurs (base PWA, barre d'adresse mobile). */
export const viewport: Viewport = {
  themeColor: "#04070f",
  colorScheme: "dark",
};

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);
  const ogImage = {
    url: "/og-image.png",
    width: 1200,
    height: 630,
    alt: dict.metadata.ogImageAlt,
  };

  return {
    metadataBase: new URL(getSiteUrl()),
    title: {
      default: dict.metadata.title,
      template: `%s · ${siteConfig.name}`,
    },
    description: dict.metadata.description,
    applicationName: siteConfig.name,
    openGraph: {
      type: "website",
      siteName: siteConfig.name,
      locale: localeOpenGraph[locale],
      title: dict.metadata.title,
      description: dict.metadata.description,
      images: [ogImage],
    },
    twitter: {
      card: "summary_large_image",
      title: dict.metadata.title,
      description: dict.metadata.description,
      images: [ogImage.url],
    },
    robots: {
      index: true,
      follow: true,
    },
  };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);

  const navItems: NavItem[] = [
    { href: localizedPath(locale, "/#plateforme"), label: dict.navigation.platform },
    { href: newsPath(locale), label: dict.navigation.news },
    { href: categoriesPath(locale), label: dict.navigation.categories },
    { href: vulnerabilitiesPath(locale), label: dict.navigation.vulnerabilities },
    { href: searchPath(locale), label: dict.navigation.search },
    { href: localizedPath(locale, "/#methode"), label: dict.navigation.method },
  ];

  const authLabels: HeaderAuthLabels = {
    login: dict.navigation.login,
    signup: dict.navigation.signup,
    dashboard: dict.navigation.dashboard,
    logout: dict.navigation.logout,
    notifications: dict.navigation.notifications,
    unreadNotifications: dict.navigation.unreadNotifications,
  };

  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="focus:bg-accent-deep sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
        >
          {dict.common.skipToContent}
        </a>

        <SiteHeader
          locale={locale}
          navItems={navItems}
          navLabel={dict.navigation.label}
          languageLabel={dict.common.languageLabel}
          menuOpenLabel={dict.navigation.menuOpen}
          menuCloseLabel={dict.navigation.menuClose}
          desktopAuthSlot={
            <Suspense
              fallback={
                <span
                  aria-hidden="true"
                  className="bg-surface/70 hidden h-9 w-36 rounded-full motion-safe:animate-pulse lg:inline-block"
                />
              }
            >
              <HeaderAuth locale={locale} variant="desktop" labels={authLabels} />
            </Suspense>
          }
          mobileAuthSlot={
            <Suspense
              fallback={
                <span
                  aria-hidden="true"
                  className="bg-surface/70 block h-11 w-full rounded-full motion-safe:animate-pulse"
                />
              }
            >
              <HeaderAuth locale={locale} variant="mobile" labels={authLabels} />
            </Suspense>
          }
        />

        <div className="flex flex-1 flex-col">{children}</div>

        <SiteFooter locale={locale} dict={dict} />
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
