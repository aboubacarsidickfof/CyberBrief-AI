import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import {
  DashboardContent,
  DashboardSkeleton,
} from "@/components/dashboard/dashboard-content";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { authPath } from "@/lib/auth/paths";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/tableau-de-bord">): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);
  return privatePageMetadata(dict.dashboard.metadataTitle, dict.dashboard.subtitle);
}

export default async function TableauDeBordPage({
  params,
}: PageProps<"/[locale]/tableau-de-bord">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  // Slug français uniquement : /en/tableau-de-bord -> /en/dashboard.
  if (locale !== "fr") {
    redirect(authPath(locale, "dashboard"));
  }

  const dict = getDictionary(locale);

  return (
    <main
      id="main"
      className="relative isolate flex-1 overflow-hidden px-5 py-12 sm:px-8 sm:py-16"
    >
      <div
        aria-hidden="true"
        className="bg-grid-fade pointer-events-none absolute inset-0 -z-10"
      />
      <div className="mx-auto w-full max-w-5xl">
        <header className="max-w-3xl">
          <p className="text-accent-strong flex items-center gap-2.5 font-mono text-xs font-medium tracking-[0.2em] uppercase">
            <span aria-hidden="true" className="bg-accent/70 h-px w-6" />
            {dict.dashboard.eyebrow}
          </p>
          <h1 className="text-foreground mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
            {dict.dashboard.title}
          </h1>
        </header>

        <div className="mt-8">
          <Suspense fallback={<DashboardSkeleton label={dict.auth.common.loading} />}>
            <DashboardContent locale={locale} dict={dict} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
