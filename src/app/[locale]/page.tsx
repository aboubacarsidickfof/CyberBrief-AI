import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Wordmark } from "@/components/brand/wordmark";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { isLocale, localeOpenGraph } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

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
      siteName: "CyberBrief AI",
      locale: localeOpenGraph[locale],
      title: dict.metadata.title,
      description: dict.metadata.description,
      url: `/${locale}`,
    },
  };
}

/**
 * Page d'accueil provisoire de la Phase 1.
 * Elle ne présente que des informations exactes sur l'état du socle :
 * aucune actualité, métrique ou donnée fictive. La Phase 2 la remplacera
 * par la véritable page d'accueil.
 */
export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden">
      <div aria-hidden className="bg-grid pointer-events-none absolute inset-0" />
      <div
        aria-hidden
        className="bg-accent/15 pointer-events-none absolute -top-48 left-1/2 h-[32rem] w-[52rem] -translate-x-1/2 rounded-full blur-[120px]"
      />

      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-6 sm:px-8">
        <Wordmark locale={locale} />
        <LanguageSwitcher currentLocale={locale} label={dict.common.languageLabel} />
      </header>

      <main
        id="main"
        className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-16 sm:px-8 sm:py-24"
      >
        <p className="border-line bg-surface/70 text-accent-strong inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1 font-mono text-xs tracking-wide">
          <span aria-hidden className="bg-accent size-1.5 rounded-full" />
          {dict.home.badge}
        </p>

        <h1 className="mt-8 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
          {dict.home.headline}
        </h1>

        <p className="text-muted mt-6 max-w-2xl text-lg leading-relaxed sm:text-xl">
          {dict.home.lead}
        </p>

        <div className="mt-14 grid gap-5 md:grid-cols-2">
          <section className="border-line bg-surface/80 rounded-2xl border p-6 backdrop-blur sm:p-8">
            <h2 className="text-accent-strong font-mono text-xs font-medium tracking-[0.18em] uppercase">
              {dict.home.statusTitle}
            </h2>
            <ul className="text-foreground/90 mt-5 space-y-3 text-sm leading-relaxed">
              {dict.home.statusItems.map((item: string) => (
                <li key={item} className="flex gap-3">
                  <span aria-hidden className="bg-accent mt-2 size-1.5 shrink-0 rounded-full" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="border-line bg-surface-elevated/70 flex flex-col rounded-2xl border p-6 sm:p-8">
            <h2 className="text-accent-strong font-mono text-xs font-medium tracking-[0.18em] uppercase">
              {dict.home.nextTitle}
            </h2>
            <p className="text-foreground/90 mt-5 text-sm leading-relaxed">{dict.home.nextText}</p>
            <p className="border-line text-muted mt-6 border-t pt-4 text-xs">
              {dict.home.noFakeData}
            </p>
          </section>
        </div>
      </main>

      <footer className="border-line/70 relative z-10 border-t">
        <div className="text-muted mx-auto flex w-full max-w-6xl flex-col gap-2 px-6 py-6 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>© CyberBrief AI. {dict.footer.rights}</p>
          <p>{dict.footer.tagline}</p>
        </div>
      </footer>
    </div>
  );
}
