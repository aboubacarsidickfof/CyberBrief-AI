import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import {
  articlePageMetadata,
  ArticlePageSkeleton,
  ArticlePageView,
} from "@/components/content/article-views";
import { articlePath } from "@/lib/content/paths";
import { isLocale } from "@/lib/i18n/config";

type ArticleRouteProps = {
  params: Promise<{ locale: string; slug: string }>;
};

export async function generateMetadata({ params }: ArticleRouteProps): Promise<Metadata> {
  const { locale, slug } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  return articlePageMetadata(locale, slug);
}

export default function ActualitePage({ params }: ArticleRouteProps) {
  return (
    <main id="main" className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-4xl px-5 py-14 sm:px-8 sm:py-20">
        <Suspense fallback={<ArticlePageSkeleton />}>
          <ActualiteRouteContent params={params} />
        </Suspense>
      </div>
    </main>
  );
}

async function ActualiteRouteContent({ params }: ArticleRouteProps) {
  const { locale, slug } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  if (locale !== "fr") {
    redirect(articlePath(locale, slug));
  }

  return <ArticlePageView locale={locale} slug={slug} />;
}
