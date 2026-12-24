import { Suspense, type ReactNode } from "react";

import { TabNav } from "@/components/ui/tab-nav";
import { accountPath, authPath, type AccountRouteKey } from "@/lib/auth/paths";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";

import { DashboardSkeleton } from "./dashboard-content";

type DashboardShellProps = {
  locale: Locale;
  dict: Dictionary;
  current: "overview" | AccountRouteKey;
  children: ReactNode;
};

/** Cadre commun de l'espace personnel : titre, onglets et contenu différé. */
export function DashboardShell({ locale, dict, current, children }: DashboardShellProps) {
  const { dashboard } = dict;
  const tabs = [
    { key: "overview", href: authPath(locale, "dashboard"), label: dashboard.title },
    { key: "bookmarks", href: accountPath(locale, "bookmarks"), label: dashboard.bookmarks.title },
    { key: "history", href: accountPath(locale, "history"), label: dashboard.history.title },
  ] as const;

  return (
    <main id="main" className="relative isolate flex-1 overflow-hidden px-5 py-12 sm:px-8 sm:py-16">
      <div aria-hidden="true" className="bg-grid-fade pointer-events-none absolute inset-0 -z-10" />
      <div className="mx-auto w-full max-w-5xl">
        <header className="max-w-3xl">
          <p className="text-accent-strong flex items-center gap-2.5 font-mono text-xs font-medium tracking-[0.2em] uppercase">
            <span aria-hidden="true" className="bg-accent/70 h-px w-6" />
            {dashboard.eyebrow}
          </p>
          <h1 className="text-foreground mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
            {current === "overview" ? dashboard.title : dashboard[current].title}
          </h1>
        </header>
        <TabNav
          label={dashboard.navLabel}
          tabs={tabs.map((tab) => ({ ...tab, current: tab.key === current }))}
        />
        <div className="mt-8">
          <Suspense fallback={<DashboardSkeleton label={dict.auth.common.loading} />}>
            {children}
          </Suspense>
        </div>
      </div>
    </main>
  );
}
