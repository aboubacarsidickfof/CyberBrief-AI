"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { switchLocaleHref } from "@/lib/content/paths";
import { localeLabels, locales, type Locale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

type LanguageSwitcherProps = {
  currentLocale: Locale;
  /** Libellé accessible du sélecteur (ex. « Langue »). */
  label: string;
  className?: string;
};

/**
 * Sélecteur de langue : liens réels vers la page équivalente.
 *
 * Les paramètres de l'adresse, et parfois son chemin, sont inconnus au
 * prérendu. Avant l'hydratation, ou sans JavaScript, les liens passent donc par
 * une route qui retrouve la page d'origine ; le reste du layout reste statique.
 */
export function LanguageSwitcher(props: LanguageSwitcherProps) {
  return (
    <Suspense fallback={<LanguageLinks {...props} />}>
      <PageLanguageLinks {...props} />
    </Suspense>
  );
}

function PageLanguageLinks(props: LanguageSwitcherProps) {
  const pathname = usePathname();
  const query = useSearchParams().toString();

  return (
    <LanguageLinks {...props} buildHref={(locale) => switchLocaleHref(pathname, query, locale)} />
  );
}

function LanguageLinks({
  currentLocale,
  label,
  className,
  buildHref,
}: LanguageSwitcherProps & { buildHref?: (locale: Locale) => string }) {
  return (
    <nav aria-label={label} className={className}>
      <ul className="border-line/80 bg-surface/60 flex items-center gap-0.5 rounded-full border p-0.5 backdrop-blur">
        {locales.map((locale) => {
          const isCurrent = locale === currentLocale;
          const linkProps = {
            hrefLang: locale,
            lang: locale,
            title: localeLabels[locale],
            "aria-current": isCurrent ? ("true" as const) : undefined,
            className: cn(
              "inline-flex h-7 min-w-8 items-center justify-center rounded-full px-2.5 font-mono text-[11px] font-medium tracking-wide uppercase transition-colors",
              isCurrent
                ? "bg-accent-deep text-white shadow-[0_4px_14px_-4px_rgba(47,107,255,0.8)]"
                : "text-muted hover:bg-surface-elevated hover:text-foreground",
            ),
          };

          return (
            <li key={locale}>
              {buildHref ? (
                <Link href={buildHref(locale)} {...linkProps}>
                  {locale}
                </Link>
              ) : (
                <a href={`/api/v1/language?lang=${locale}`} rel="nofollow" {...linkProps}>
                  {locale}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
