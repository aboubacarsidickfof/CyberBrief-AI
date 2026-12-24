import { Suspense, type ReactNode } from "react";

import { ContentPageHeader } from "@/components/content/page-header";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-content";
import { TabNav } from "@/components/ui/tab-nav";
import {
  adminCategoriesPath,
  adminMonitoringHref,
  adminPath,
  adminSourcesPath,
  adminUsersHref,
} from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";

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
        <TabNav
          label={nav.label}
          tabs={tabs.map((tab) => ({
            href: tab.href,
            label: nav[tab.key],
            current: tab.key === current,
          }))}
        />
        <div className="mt-8">
          <Suspense fallback={<DashboardSkeleton label={dict.admin.loading} />}>
            {children}
          </Suspense>
        </div>
      </div>
    </main>
  );
}
