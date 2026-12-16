import Link from "next/link";

import { localeLabels, locales, localizedPath, type Locale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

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
      <ul className="border-line/80 bg-surface/60 flex items-center gap-0.5 rounded-full border p-0.5 backdrop-blur">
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
                className={cn(
                  "inline-flex h-7 min-w-8 items-center justify-center rounded-full px-2.5 font-mono text-[11px] font-medium tracking-wide uppercase transition-colors",
                  isCurrent
                    ? "bg-accent-deep text-white shadow-[0_4px_14px_-4px_rgba(47,107,255,0.8)]"
                    : "text-muted hover:bg-surface-elevated hover:text-foreground",
                )}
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
