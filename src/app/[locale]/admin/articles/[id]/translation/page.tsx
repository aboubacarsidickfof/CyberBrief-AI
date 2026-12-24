import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { TranslationReview } from "@/components/admin/translation-review";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-content";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

/** Durée laissée à la préparation d'une traduction par l'IA (action serveur). */
export const maxDuration = 60;

type ReviewPageProps = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: ReviewPageProps): Promise<Metadata> {
  const { locale } = await params;
  const { admin } = getDictionary(locale);

  return privatePageMetadata(admin.translation.title, admin.description);
}

export default function ReviewPage({ params }: ReviewPageProps) {
  return (
    <main id="main" className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
        <Suspense fallback={<DashboardSkeleton label="…" />}>
          <ReviewContent params={params} />
        </Suspense>
      </div>
    </main>
  );
}

async function ReviewContent({ params }: ReviewPageProps) {
  const { locale, id } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  return <TranslationReview locale={locale} dict={getDictionary(locale)} id={id} />;
}
