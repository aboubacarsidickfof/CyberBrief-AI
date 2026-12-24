import Link from "next/link";

import { Wordmark } from "@/components/brand/wordmark";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { SubscribeForm } from "@/components/newsletter/subscribe-form";
import {
  categoriesPath,
  contentPath,
  newsPath,
  pricingPath,
  searchPath,
  vulnerabilitiesPath,
} from "@/lib/content/paths";
import { localizedPath, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { LEGAL_PAGES } from "@/lib/legal/documents";
import { getLegal } from "@/server/legal";
import { isEmailConfigured } from "@/server/email/resend";

type SiteFooterProps = {
  locale: Locale;
  dict: Dictionary;
};

/** Pied de page commun : marque, navigation, langue et mentions. */
export function SiteFooter({ locale, dict }: SiteFooterProps) {
  const exploreLinks = [
    { href: localizedPath(locale, "/#plateforme"), label: dict.navigation.platform },
    { href: newsPath(locale), label: dict.navigation.news },
    { href: categoriesPath(locale), label: dict.navigation.categories },
    { href: vulnerabilitiesPath(locale), label: dict.navigation.vulnerabilities },
    { href: searchPath(locale), label: dict.navigation.search },
    { href: localizedPath(locale, "/#methode"), label: dict.navigation.method },
    { href: pricingPath(locale), label: dict.navigation.pricing },
  ];

  return (
    <footer className="border-line/70 relative border-t">
      <div className="mx-auto w-full max-w-7xl px-5 py-14 sm:px-8">
        {isEmailConfigured() ? (
          <section
            aria-labelledby="newsletter-title"
            className="border-line/60 mb-12 grid gap-6 border-b pb-12 lg:grid-cols-2 lg:gap-16"
          >
            <div className="max-w-md">
              <h2 id="newsletter-title" className="text-lg font-semibold">
                {dict.newsletter.title}
              </h2>
              <p className="text-muted mt-2 text-sm leading-relaxed">{dict.newsletter.text}</p>
            </div>
            <SubscribeForm locale={locale} copy={dict.newsletter} />
          </section>
        ) : null}

        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr]">
          <div className="max-w-sm">
            <Wordmark locale={locale} />
            <p className="text-muted mt-5 text-sm leading-relaxed">{dict.footer.description}</p>
            <p className="text-accent-strong mt-5 font-mono text-[11px] tracking-[0.18em] uppercase">
              {dict.footer.baseline}
            </p>
          </div>

          <div>
            <h2 className="text-muted font-mono text-[11px] font-medium tracking-[0.18em] uppercase">
              {dict.footer.exploreTitle}
            </h2>
            <ul className="mt-4 space-y-2.5">
              {exploreLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-foreground/80 hover:text-accent-strong text-sm transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-muted font-mono text-[11px] font-medium tracking-[0.18em] uppercase">
              {dict.footer.languageTitle}
            </h2>
            <LanguageSwitcher
              currentLocale={locale}
              label={dict.common.languageLabel}
              className="mt-4 w-fit"
            />
            <p className="text-muted mt-3 max-w-xs text-xs leading-relaxed">
              {dict.footer.languageNote}
            </p>
          </div>
        </div>

        <div className="border-line/60 text-muted mt-12 flex flex-col gap-2 border-t pt-6 text-xs sm:flex-row sm:items-center sm:justify-between">
          {getLegal() ? (
            <nav aria-label={dict.legal.eyebrow}>
              <ul className="flex flex-wrap gap-x-5 gap-y-2">
                {LEGAL_PAGES.map((page) => (
                  <li key={page}>
                    <Link
                      href={contentPath(locale, page)}
                      className="hover:text-accent-strong underline-offset-4 transition-colors hover:underline"
                    >
                      {dict.legal.pages[page].title}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
          <p>© CyberBrief AI. {dict.footer.rights}</p>
          <p>{dict.footer.tagline}</p>
        </div>
      </div>
    </footer>
  );
}
