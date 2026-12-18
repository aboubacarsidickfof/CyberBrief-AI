import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ArticleCard } from "@/components/content/article-card";
import { ContentPageHeader } from "@/components/content/page-header";
import { ContentSkeleton } from "@/components/content/content-skeleton";
import { Pagination } from "@/components/content/pagination";
import { StatePanel } from "@/components/content/state-panel";
import { buttonVariants } from "@/components/ui/button";
import { newsListHref, newsPath } from "@/lib/content/paths";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import type { Locale } from "@/lib/i18n/config";
import { publicPageMetadata } from "@/lib/seo";
import {
  NEWS_PAGE_SIZE,
  parseNewsFilters,
  type SearchParamsRecord,
} from "@/lib/validation/content";
import { getCategoryList } from "@/server/queries/categories";
import { getArticleList } from "@/server/queries/news";

export function newsPageMetadata(locale: Locale): Metadata {
  const dict = getDictionary(locale);

  return publicPageMetadata({
    locale,
    title: dict.news.metadataTitle,
    description: dict.news.description,
    path: newsPath(locale),
    languages: { fr: newsPath("fr"), en: newsPath("en") },
  });
}

type NewsPageViewProps = {
  locale: Locale;
  searchParams: Promise<SearchParamsRecord>;
};

export function NewsPageView({ locale, searchParams }: NewsPageViewProps) {
  const dict = getDictionary(locale);

  return (
    <main id="main" className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
        <ContentPageHeader
          eyebrow={dict.news.eyebrow}
          title={dict.news.title}
          description={dict.news.description}
        />

        <div className="mt-10">
          <Suspense fallback={<ContentSkeleton label={dict.news.list.loading} count={6} />}>
            <NewsResults locale={locale} dict={dict} searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}

async function NewsResults({
  locale,
  dict,
  searchParams,
}: {
  locale: Locale;
  dict: Dictionary;
  searchParams: Promise<SearchParamsRecord>;
}) {
  const resolvedSearchParams = await searchParams;
  const filters = parseNewsFilters(resolvedSearchParams);
  const hasActiveFilters = Boolean(filters.q || filters.category || filters.criticality);

  const [categoriesResult, articlesResult] = await Promise.all([
    getCategoryList(locale),
    getArticleList({
      locale,
      ...(filters.q ? { q: filters.q } : {}),
      ...(filters.category ? { category: filters.category } : {}),
      ...(filters.criticality ? { criticality: filters.criticality } : {}),
      page: filters.page,
      limit: NEWS_PAGE_SIZE,
    }),
  ]);

  return (
    <div className="space-y-10">
      <form
        method="get"
        action={newsPath(locale)}
        aria-label={dict.news.filters.label}
        className="border-line/80 bg-surface/40 grid gap-4 rounded-2xl border p-5 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="lg:col-span-2">
          <label
            htmlFor="news-q"
            className="text-muted mb-1.5 block font-mono text-[11px] tracking-[0.14em] uppercase"
          >
            {dict.news.filters.searchLabel}
          </label>
          <input
            id="news-q"
            name="q"
            type="search"
            defaultValue={filters.q ?? ""}
            maxLength={120}
            placeholder={dict.news.filters.searchPlaceholder}
            className="border-line/80 bg-background/60 focus:border-accent-strong w-full rounded-xl border px-3 py-2 text-sm focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="news-category"
            className="text-muted mb-1.5 block font-mono text-[11px] tracking-[0.14em] uppercase"
          >
            {dict.news.filters.categoryLabel}
          </label>
          <select
            id="news-category"
            name="category"
            defaultValue={filters.category ?? ""}
            className="border-line/80 bg-background/60 focus:border-accent-strong w-full rounded-xl border px-3 py-2 text-sm focus:outline-none"
          >
            <option value="">{dict.news.filters.allCategories}</option>
            {categoriesResult.status === "ok"
              ? categoriesResult.categories.map((category) => (
                  <option key={category.slug} value={category.slug}>
                    {category.name}
                  </option>
                ))
              : null}
          </select>
        </div>

        <div>
          <label
            htmlFor="news-criticality"
            className="text-muted mb-1.5 block font-mono text-[11px] tracking-[0.14em] uppercase"
          >
            {dict.news.filters.criticalityLabel}
          </label>
          <select
            id="news-criticality"
            name="criticality"
            defaultValue={filters.criticality ?? ""}
            className="border-line/80 bg-background/60 focus:border-accent-strong w-full rounded-xl border px-3 py-2 text-sm focus:outline-none"
          >
            <option value="">{dict.news.filters.allCriticalities}</option>
            <option value="low">{dict.news.criticality.low}</option>
            <option value="medium">{dict.news.criticality.medium}</option>
            <option value="high">{dict.news.criticality.high}</option>
            <option value="critical">{dict.news.criticality.critical}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-end gap-3 sm:col-span-2 lg:col-span-4">
          <button type="submit" className={buttonVariants({ variant: "primary", size: "sm" })}>
            {dict.news.filters.submit}
          </button>
          {hasActiveFilters ? (
            <Link
              href={newsPath(locale)}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              {dict.news.filters.reset}
            </Link>
          ) : null}
        </div>
      </form>

      {articlesResult.status === "unavailable" ? (
        <StatePanel
          tone="error"
          title={dict.news.list.unavailableTitle}
          text={dict.news.list.unavailableText}
        />
      ) : articlesResult.articles.length === 0 ? (
        <StatePanel
          title={hasActiveFilters ? dict.news.list.emptyFilteredTitle : dict.news.list.emptyTitle}
          text={hasActiveFilters ? dict.news.list.emptyFilteredText : dict.news.list.emptyText}
        >
          {hasActiveFilters ? (
            <Link
              href={newsPath(locale)}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              {dict.news.filters.reset}
            </Link>
          ) : null}
        </StatePanel>
      ) : (
        <>
          <p className="text-muted font-mono text-xs tracking-[0.14em] uppercase">
            {articlesResult.total}{" "}
            {articlesResult.total === 1 ? dict.news.list.resultsOne : dict.news.list.resultsMany}
          </p>

          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {articlesResult.articles.map((article) => (
              <li key={article.id}>
                <ArticleCard article={article} locale={locale} dict={dict} />
              </li>
            ))}
          </ul>

          <Pagination
            page={articlesResult.page}
            totalPages={articlesResult.totalPages}
            labels={{
              previous: dict.news.list.previous,
              next: dict.news.list.next,
              paginationLabel: dict.news.list.paginationLabel,
              pageOf: dict.news.list.pageOf,
            }}
            buildHref={(page) => newsListHref(locale, { ...filters, page })}
          />
        </>
      )}
    </div>
  );
}
