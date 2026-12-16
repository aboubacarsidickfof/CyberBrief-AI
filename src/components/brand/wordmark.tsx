import Link from "next/link";

import { LogoMark } from "@/components/brand/logo-mark";
import { localizedPath, type Locale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

type WordmarkProps = {
  locale: Locale;
  className?: string;
};

/**
 * Logo CyberBrief AI : symbole + nom + pastille « AI ».
 * Renvoie vers l'accueil localisé. Le nom accessible provient du texte visible
 * (« CyberBrief AI ») : pas d'aria-label divergent.
 */
export function Wordmark({ locale, className }: WordmarkProps) {
  return (
    <Link
      href={localizedPath(locale)}
      className={cn("group inline-flex w-fit items-center gap-2.5", className)}
    >
      <LogoMark className="size-9 transition-transform duration-300 group-hover:scale-[1.04]" />
      <span className="text-foreground flex items-center gap-1.5 font-mono text-[0.8rem] font-semibold tracking-[0.18em] uppercase">
        CyberBrief{" "}
        <span className="bg-accent-deep group-hover:bg-accent-strong group-hover:text-background inline-flex h-5 items-center rounded-md px-1.5 text-[0.65rem] font-bold tracking-[0.08em] text-white transition-colors">
          AI
        </span>
      </span>
    </Link>
  );
}
