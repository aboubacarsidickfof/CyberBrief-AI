import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ArticleCard } from "@/components/content/article-card";
import { ContentPageHeader } from "@/components/content/page-header";
import { ContentSkeleton } from "@/components/content/content-skeleton";
import { Pagination } from "@/components/content/pagination";
import { StatePanel } from "@/components/content/state-panel";
import { buttonVariants } from "@/components/ui/button";
import { fillTemplate } from "@/lib/content/format";
import { searchHref, searchPath } from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { publicPageMetadata } from "@/lib/seo";
import {
  NEWS_PAGE_SIZE,
  parseNewsFilters,
  sanitizeSearchQuery,
  type SearchParamsRecord,
} from "@/lib/validation/content";
import { getArticleList } from "@/server/queries/news";

export function searchPageMetadata(locale: Locale): Metadata {
  const dict = getDictionary(locale);

  return publicPageMetadata({
    locale,
    title: dict.search.metadataTitle,
    description: dict.search.description,
    path: searchPath(locale),
    languages: { fr: searchPath("fr"), en: searchPath("en") },
    noindex: true,
  });
}

type SearchPageViewProps = {
  locale: Locale;
  searchParams: Promise<SearchParamsRecord>;
};

export function SearchPageView({ locale, searchParams }: SearchPageViewProps) {
  const dict = getDictionary(locale);

  return (
    <main id="main" className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
        <ContentPageHeader
          eyebrow={dict.search.eyebrow}
          title={dict.search.title}
          description={dict.search.description}
        />

        <div className="mt-10">
          <Suspense fallback={<ContentSkeleton label={dict.news.list.loading} count={6} />}>
            <SearchContent locale={locale} dict={dict} searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}

async function SearchContent({
  locale,
  dict,
  searchParams,
}: {
  locale: Locale;
  dict: Dictionary;
  searchParams: Promise<SearchParamsRecord>;
}) {
  const resolvedSearchParams = await searchParams;
  const rawQuery = resolvedSearchParams.q;
  const firstQuery = Array.isArray(rawQuery) ? rawQuery[0] : rawQuery;
  const query = sanitizeSearchQuery(firstQuery);
  const page = parseNewsFilters({ page: resolvedSearchParams.page }).page;

  return (
    <div className="space-y-10">
      <form
        method="get"
        action={searchPath(locale)}
        className="border-line/80 bg-surface/40 grid gap-3 rounded-2xl border p-5 sm:grid-cols-[1fr_auto]"
      >
        <div>
          <label
            htmlFor="search-q"
            className="text-muted mb-1.5 block font-mono text-[11px] tracking-[0.14em] uppercase"
          >
            {dict.search.inputLabel}
          </label>
          <input
            id="search-q"
            name="q"
            type="search"
            defaultValue={query ?? ""}
            maxLength={120}
            placeholder={dict.search.placeholder}
            className="border-line/80 bg-background/60 focus:border-accent-strong w-full rounded-xl border px-3 py-2 text-sm focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <button type="submit" className={buttonVariants({ variant: "primary", size: "sm" })}>
            {dict.search.submit}
          </button>
          {query ? (
            <Link
              href={searchPath(locale)}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              {dict.search.clear}
            </Link>
          ) : null}
        </div>
      </form>

      {!query ? (
        <StatePanel title={dict.search.promptTitle} text={dict.search.promptText} />
      ) : (
        <SearchResults locale={locale} dict={dict} query={query} page={page} />
      )}
    </div>
  );
}

async function SearchResults({
  locale,
  dict,
  query,
  page,
}: {
  locale: Locale;
  dict: Dictionary;
  query: string;
  page: number;
}) {
  const result = await getArticleList({
    locale,
    q: query,
    page,
    limit: NEWS_PAGE_SIZE,
  });

  const heading = fillTemplate(dict.search.resultsFor, { query });

  if (result.status === "unavailable") {
    return (
      <StatePanel
        tone="error"
        title={dict.news.list.unavailableTitle}
        text={dict.news.list.unavailableText}
      />
    );
  }

  if (result.articles.length === 0) {
    return (
      <div className="space-y-5">
        <h2 className="text-2xl font-semibold tracking-tight">{heading}</h2>
        <StatePanel title={dict.search.noResultsTitle} text={dict.search.noResultsText} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-semibold tracking-tight">{heading}</h2>

      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {result.articles.map((article) => (
          <li key={article.id}>
            <ArticleCard article={article} locale={locale} dict={dict} />
          </li>
        ))}
      </ul>

      <Pagination
        page={result.page}
        totalPages={result.totalPages}
        labels={{
          previous: dict.news.list.previous,
          next: dict.news.list.next,
          paginationLabel: dict.news.list.paginationLabel,
          pageOf: dict.news.list.pageOf,
        }}
        buildHref={(targetPage) => searchHref(locale, { q: query, page: targetPage })}
      />
    </div>
  );
}
