import Link from "next/link";

import { localizedPath, type Locale } from "@/lib/i18n/config";

type WordmarkProps = {
  locale: Locale;
  className?: string;
};

/**
 * Logo typographique CYBERBRIEF AI.
 * Renvoie vers l'accueil localisé.
 */
export function Wordmark({ locale, className }: WordmarkProps) {
  return (
    <Link
      href={localizedPath(locale)}
      aria-label="CyberBrief AI"
      className={[
        "group inline-flex items-baseline gap-1.5 font-mono text-sm font-semibold tracking-[0.22em] uppercase",
        className ?? "",
      ].join(" ")}
    >
      <span className="text-foreground">CyberBrief</span>
      <span className="text-accent-strong group-hover:text-accent transition-colors">AI</span>
    </Link>
  );
}
