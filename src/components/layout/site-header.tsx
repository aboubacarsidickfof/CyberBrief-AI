"use client";

import { ArrowUpRight, Menu, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

import { Wordmark } from "@/components/brand/wordmark";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import type { Locale } from "@/lib/i18n/config";

export type NavItem = {
  href: string;
  label: string;
};

type SiteHeaderProps = {
  locale: Locale;
  navItems: NavItem[];
  navLabel: string;
  languageLabel: string;
  menuOpenLabel: string;
  menuCloseLabel: string;
  desktopAuthSlot: ReactNode;
  mobileAuthSlot: ReactNode;
};

/**
 * En-tête de site : marque, navigation principale, sélecteur de langue,
 * emplacements d'authentification et menu mobile accessible (fermeture par
 * Échap, clic sur un lien ou passage au format bureau, verrouillage du
 * défilement quand il est ouvert).
 */
export function SiteHeader({
  locale,
  navItems,
  navLabel,
  languageLabel,
  menuOpenLabel,
  menuCloseLabel,
  desktopAuthSlot,
  mobileAuthSlot,
}: SiteHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    const desktopQuery = window.matchMedia("(min-width: 1024px)");
    const handleChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        setMenuOpen(false);
      }
    };

    desktopQuery.addEventListener("change", handleChange);
    return () => desktopQuery.removeEventListener("change", handleChange);
  }, []);

  return (
    <header className="border-line/70 bg-background/80 sticky top-0 z-40 border-b backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
        <Wordmark locale={locale} />

        <nav aria-label={navLabel} className="hidden items-center gap-1 lg:flex">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-muted hover:bg-surface/70 hover:text-foreground rounded-full px-2 py-2 text-sm whitespace-nowrap transition-colors xl:px-3.5"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {desktopAuthSlot}
          <LanguageSwitcher
            currentLocale={locale}
            label={languageLabel}
            className="hidden sm:block"
          />
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            aria-label={menuOpen ? menuCloseLabel : menuOpenLabel}
            className="border-line/80 bg-surface/60 text-foreground hover:border-accent/50 hover:bg-surface-elevated inline-flex size-9 items-center justify-center rounded-full border transition-colors lg:hidden"
          >
            {menuOpen ? (
              <X className="size-4" aria-hidden="true" />
            ) : (
              <Menu className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {menuOpen ? (
        <div
          id="mobile-navigation"
          onClick={(event) => {
            if ((event.target as HTMLElement).closest("a")) {
              setMenuOpen(false);
            }
          }}
          className="border-line/70 bg-background/95 max-h-[calc(100dvh-4rem)] overflow-y-auto border-t backdrop-blur-xl lg:hidden"
        >
          <div className="mx-auto w-full max-w-7xl px-5 py-4 sm:px-8">
            <nav aria-label={navLabel}>
              <ul className="divide-line/60 divide-y">
                {navItems.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="text-foreground/90 hover:text-accent-strong flex items-center justify-between py-3.5 text-base transition-colors"
                    >
                      {item.label}
                      <ArrowUpRight className="text-muted/70 size-4" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="border-line/60 mt-4 border-t pt-4">{mobileAuthSlot}</div>

            <div className="mt-4 flex items-center justify-between gap-3">
              <span className="text-muted font-mono text-[11px] tracking-[0.14em] uppercase">
                {languageLabel}
              </span>
              <LanguageSwitcher currentLocale={locale} label={languageLabel} />
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
