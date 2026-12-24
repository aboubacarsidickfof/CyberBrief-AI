import { ArrowLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { ArticleCard } from "@/components/content/article-card";
import { CategoryIcon } from "@/components/content/category-icon";
import { FollowButton } from "@/components/content/follow-button";
import { Pagination } from "@/components/content/pagination";
import { StatePanel } from "@/components/content/state-panel";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/dal";
import { authPath, withNextParam } from "@/lib/auth/paths";
import { categoriesPath, categoryListHref, categoryPath } from "@/lib/content/paths";
import { isLocale, localizedPath } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { publicPageMetadata } from "@/lib/seo";
import {
  NEWS_PAGE_SIZE,
  isValidContentSlug,
  parseNewsFilters,
  type SearchParamsRecord,
} from "@/lib/validation/content";
import { getFollowedCategoryIds } from "@/server/queries/account";
import { getCategoryBySlug } from "@/server/queries/categories";
import { getArticleList } from "@/server/queries/news";

type CategoryDetailPageProps = {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<SearchParamsRecord>;
};

export async function generateMetadata({
  params,
}: Pick<CategoryDetailPageProps, "params">): Promise<Metadata> {
  const { locale, slug } = await params;

  if (!isLocale(locale) || !isValidContentSlug(slug)) {
    notFound();
  }

  const dict = getDictionary(locale);
  const fallbackPath = categoryPath(locale, slug);
  const languages = {
    fr: categoryPath("fr", slug),
    en: categoryPath("en", slug),
  };

  const result = await getCategoryBySlug(slug, locale);

  if (result.status === "not_found") {
    notFound();
  }

  if (result.status === "unavailable") {
    return publicPageMetadata({
      locale,
      title: dict.categories.metadataTitle,
      description: dict.categories.description,
      path: fallbackPath,
      languages,
    });
  }

  return publicPageMetadata({
    locale,
    title: result.category.name,
    description: result.category.description ?? dict.categories.description,
    path: categoryPath(locale, slug),
    languages,
  });
}

export default function CategoryDetailPage({ params, searchParams }: CategoryDetailPageProps) {
  return (
    <main id="main" className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
        <Suspense fallback={<CategorySkeleton />}>
          <CategoryDetailContent params={params} searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

function CategorySkeleton() {
  return (
    <div aria-hidden="true" className="space-y-6 motion-safe:animate-pulse">
      <div className="bg-surface-elevated h-4 w-48 rounded-md" />
      <div className="bg-surface-elevated h-10 w-2/3 rounded-lg" />
      <div className="bg-surface-elevated h-5 w-full max-w-xl rounded-md" />
      <div className="grid gap-5 pt-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="border-line/70 bg-surface/30 h-56 rounded-2xl border" />
        ))}
      </div>
    </div>
  );
}

async function CategoryDetailContent({ params, searchParams }: CategoryDetailPageProps) {
  const { locale, slug } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  if (!isValidContentSlug(slug)) {
    notFound();
  }

  const dict = getDictionary(locale);
  const resolvedSearchParams = await searchParams;
  const page = parseNewsFilters({ page: resolvedSearchParams.page }).page;

  const categoryResult = await getCategoryBySlug(slug, locale);

  if (categoryResult.status === "not_found") {
    notFound();
  }

  if (categoryResult.status === "unavailable") {
    return (
      <StatePanel
        tone="error"
        title={dict.categories.emptyTitle}
        text={dict.categories.emptyText}
      />
    );
  }

  const category = categoryResult.category;
  const user = await getCurrentUser();
  const [articlesResult, followedIds] = await Promise.all([
    getArticleList({ locale, category: category.slug, page, limit: NEWS_PAGE_SIZE }),
    user ? getFollowedCategoryIds(user.id) : null,
  ]);

  return (
    <div className="space-y-10">
      <nav
        aria-label={dict.common.breadcrumbLabel}
        className="text-muted flex flex-wrap items-center gap-2 text-xs"
      >
        <Link href={localizedPath(locale)} className="hover:text-foreground transition-colors">
          {dict.common.home}
        </Link>
        <ChevronRight className="size-3.5" aria-hidden="true" />
        <Link href={categoriesPath(locale)} className="hover:text-foreground transition-colors">
          {dict.categories.metadataTitle}
        </Link>
        <ChevronRight className="size-3.5" aria-hidden="true" />
        <span aria-current="page" className="text-foreground/80">
          {category.name}
        </span>
      </nav>

      <header className="flex items-start gap-4">
        <span className="border-accent/20 bg-accent/10 text-accent-strong hidden size-12 shrink-0 items-center justify-center rounded-xl border sm:flex">
          <CategoryIcon slug={category.slug} className="size-5" />
        </span>
        <div>
          <p className="text-accent-strong font-mono text-xs font-medium tracking-[0.2em] uppercase">
            {dict.categories.eyebrow}
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            {category.name}
          </h1>
          {category.description ? (
            <p className="text-muted mt-3 max-w-2xl text-base leading-relaxed">
              {category.description}
            </p>
          ) : null}
          <div className="mt-5">
            <FollowButton
              categoryId={category.id}
              followed={followedIds?.includes(category.id) ?? false}
              {...(user
                ? {}
                : {
                    loginHref: withNextParam(
                      authPath(locale, "login"),
                      categoryPath(locale, category.slug),
                    ),
                  })}
              copy={dict.categories.follow}
              errors={dict.dashboard.settings.errors}
            />
          </div>
        </div>
      </header>

      <section aria-label={dict.categories.articlesLabel} className="space-y-6">
        {articlesResult.status === "unavailable" ? (
          <StatePanel
            tone="error"
            title={dict.news.list.unavailableTitle}
            text={dict.news.list.unavailableText}
          />
        ) : articlesResult.articles.length === 0 ? (
          <StatePanel
            title={dict.categories.emptyArticlesTitle}
            text={dict.categories.emptyArticlesText}
          />
        ) : (
          <>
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
              buildHref={(targetPage) => categoryListHref(locale, category.slug, targetPage)}
            />
          </>
        )}
      </section>

      <div className="border-line/60 border-t pt-8">
        <Link
          href={categoriesPath(locale)}
          className={buttonVariants({ variant: "secondary", size: "sm" })}
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          {dict.categories.backToCategories}
        </Link>
      </div>
    </div>
  );
}
