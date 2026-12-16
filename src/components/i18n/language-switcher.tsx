import Link from "next/link";

import { localeLabels, locales, localizedPath, type Locale } from "@/lib/i18n/config";

type LanguageSwitcherProps = {
  currentLocale: Locale;
  /** Libellé accessible du sélecteur (ex. « Langue »). */
  label: string;
  /** Chemin interne à conserver lors du changement de langue. */
  path?: string;
  className?: string;
};

/**
 * Sélecteur de langue accessible (liens réels, indexables, sans JavaScript).
 */
export function LanguageSwitcher({
  currentLocale,
  label,
  path = "/",
  className,
}: LanguageSwitcherProps) {
  return (
    <nav aria-label={label} className={className}>
      <ul className="border-line bg-surface/70 flex items-center gap-1 rounded-full border p-1">
        {locales.map((locale) => {
          const isCurrent = locale === currentLocale;

          return (
            <li key={locale}>
              <Link
                href={localizedPath(locale, path)}
                hrefLang={locale}
                lang={locale}
                title={localeLabels[locale]}
                aria-current={isCurrent ? "true" : undefined}
                className={[
                  "inline-flex h-7 min-w-9 items-center justify-center rounded-full px-2.5 font-mono text-xs font-medium tracking-wide uppercase transition-colors",
                  isCurrent
                    ? "bg-accent text-white"
                    : "text-muted hover:bg-surface-elevated hover:text-foreground",
                ].join(" ")}
              >
                {locale}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
