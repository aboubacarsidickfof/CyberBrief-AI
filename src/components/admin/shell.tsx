import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import { ContentPageHeader } from "@/components/content/page-header";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-content";
import {
  adminCategoriesPath,
  adminMonitoringHref,
  adminPath,
  adminSourcesPath,
  adminUsersHref,
} from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

type AdminShellProps = {
  locale: Locale;
  dict: Dictionary;
  current: "articles" | "categories" | "sources" | "users" | "monitoring";
  title: string;
  description: string;
  children: ReactNode;
};

/** Cadre commun des pages d'administration : titre, onglets et contenu différé. */
export function AdminShell({
  locale,
  dict,
  current,
  title,
  description,
  children,
}: AdminShellProps) {
  const { nav } = dict.admin;
  const tabs = [
    { key: "articles", href: adminPath(locale) },
    { key: "categories", href: adminCategoriesPath(locale) },
    { key: "sources", href: adminSourcesPath(locale) },
    { key: "users", href: adminUsersHref(locale) },
    { key: "monitoring", href: adminMonitoringHref(locale) },
  ] as const;

  return (
    <main id="main" className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
        <ContentPageHeader eyebrow={dict.admin.eyebrow} title={title} description={description} />
        <nav aria-label={nav.label} className="border-line/80 mt-8 border-b">
          <ul className="flex flex-wrap gap-x-6">
            {tabs.map((tab) => (
              <li key={tab.key}>
                <Link
                  href={tab.href}
                  aria-current={tab.key === current ? "page" : undefined}
                  className={cn(
                    "block border-b-2 py-3 text-sm font-medium transition-colors",
                    tab.key === current
                      ? "border-accent text-foreground"
                      : "text-muted hover:text-foreground border-transparent",
                  )}
                >
                  {nav[tab.key]}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-8">
          <Suspense fallback={<DashboardSkeleton label={dict.admin.loading} />}>
            {children}
          </Suspense>
        </div>
      </div>
    </main>
  );
}
