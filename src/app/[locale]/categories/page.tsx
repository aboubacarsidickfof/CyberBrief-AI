import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { CategoryIcon } from "@/components/content/category-icon";
import { ContentSkeleton } from "@/components/content/content-skeleton";
import { ContentPageHeader } from "@/components/content/page-header";
import { StatePanel } from "@/components/content/state-panel";
import { categoriesPath, categoryPath } from "@/lib/content/paths";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { publicPageMetadata } from "@/lib/seo";
import { getCategoryList } from "@/server/queries/categories";

type CategoriesPageProps = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: CategoriesPageProps): Promise<Metadata> {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);

  return publicPageMetadata({
    locale,
    title: dict.categories.metadataTitle,
    description: dict.categories.description,
    path: categoriesPath(locale),
    languages: { fr: categoriesPath("fr"), en: categoriesPath("en") },
  });
}

export default async function CategoriesPage({ params }: CategoriesPageProps) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);

  return (
    <main id="main" className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
        <ContentPageHeader
          eyebrow={dict.categories.eyebrow}
          title={dict.categories.title}
          description={dict.categories.description}
        />

        <div className="mt-10">
          <Suspense fallback={<ContentSkeleton label={dict.categories.loading} count={6} />}>
            <CategoryGrid locale={locale} dict={dict} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}

async function CategoryGrid({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  const result = await getCategoryList(locale);

  if (result.status === "unavailable") {
    return (
      <StatePanel
        tone="error"
        title={dict.categories.emptyTitle}
        text={dict.categories.emptyText}
      />
    );
  }

  if (result.categories.length === 0) {
    return (
      <StatePanel title={dict.categories.listEmptyTitle} text={dict.categories.listEmptyText} />
    );
  }

  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {result.categories.map((category) => (
        <li key={category.slug}>
          <Link
            href={categoryPath(locale, category.slug)}
            className="group border-line/80 bg-surface/40 hover:border-accent/35 hover:bg-surface/70 flex h-full gap-4 rounded-2xl border p-5 transition-colors duration-300"
          >
            <span className="border-accent/20 bg-accent/10 text-accent-strong group-hover:border-accent/40 flex size-10 shrink-0 items-center justify-center rounded-lg border transition-colors">
              <CategoryIcon slug={category.slug} className="size-[1.1rem]" />
            </span>
            <span className="min-w-0">
              <span className="block text-[0.95rem] font-semibold tracking-tight">
                {category.name}
              </span>
              {category.description ? (
                <span className="text-muted mt-1.5 block text-sm leading-relaxed">
                  {category.description}
                </span>
              ) : null}
              <span className="text-accent-strong mt-3 inline-flex items-center gap-1.5 text-xs font-medium">
                {dict.categories.explore}
                <ArrowRight
                  className="size-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none"
                  aria-hidden="true"
                />
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
