import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import {
  vulnerabilityPageMetadata,
  VulnerabilityPageSkeleton,
  VulnerabilityPageView,
} from "@/components/content/vulnerability-views";
import { vulnerabilityPath } from "@/lib/content/paths";
import { isLocale } from "@/lib/i18n/config";
import { normalizeCveId } from "@/lib/validation/content";

type VulnerabilityRouteProps = {
  params: Promise<{ locale: string; cveId: string }>;
};

export async function generateMetadata({ params }: VulnerabilityRouteProps): Promise<Metadata> {
  const { locale, cveId: rawCveId } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const cveId = normalizeCveId(rawCveId);

  if (!cveId) {
    notFound();
  }

  return vulnerabilityPageMetadata(locale, cveId);
}

export default function VulnerabilitePage({ params }: VulnerabilityRouteProps) {
  return (
    <main id="main" className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-4xl px-5 py-14 sm:px-8 sm:py-20">
        <Suspense fallback={<VulnerabilityPageSkeleton />}>
          <VulnerabiliteRouteContent params={params} />
        </Suspense>
      </div>
    </main>
  );
}

async function VulnerabiliteRouteContent({ params }: VulnerabilityRouteProps) {
  const { locale, cveId: rawCveId } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const cveId = normalizeCveId(rawCveId);

  if (!cveId) {
    notFound();
  }

  if (locale !== "fr") {
    redirect(vulnerabilityPath(locale, cveId));
  }

  return <VulnerabilityPageView locale={locale} cveId={cveId} />;
}
