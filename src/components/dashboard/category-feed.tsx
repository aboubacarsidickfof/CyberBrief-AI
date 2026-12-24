import "server-only";

import Link from "next/link";

import { ArticleCard } from "@/components/content/article-card";
import { Pagination } from "@/components/content/pagination";
import { StatePanel } from "@/components/content/state-panel";
import { buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/dal";
import { accountPath } from "@/lib/auth/paths";
import { accountListHref, categoryPath } from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { NEWS_PAGE_SIZE, parsePageNumber } from "@/lib/validation/content";
import { getFollowedCategoryIds } from "@/server/queries/account";
import { getCategoryList } from "@/server/queries/categories";
import { getArticleList } from "@/server/queries/news";

type CategoryFeedProps = {
  locale: Locale;
  dict: Dictionary;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** « Ma veille » : derniers articles des catégories suivies. */
export async function CategoryFeed({ locale, dict, searchParams }: CategoryFeedProps) {
  const page = parsePageNumber((await searchParams).page);
  const user = await requireUser(locale, accountPath(locale, "feed"));
  const [categories, followed] = await Promise.all([
    getCategoryList(locale),
    getFollowedCategoryIds(user.id),
  ]);
  const { dashboard, news } = dict;
  const copy = dashboard.feed;
  const unavailable = (
    <StatePanel tone="error" title={dashboard.unavailableTitle} text={dashboard.unavailableText} />
  );

  if (categories.status === "unavailable" || !followed) {
    return unavailable;
  }

  const settingsLink = (
    <Link
      href={accountPath(locale, "settings")}
      className={buttonVariants({ variant: "secondary", size: "sm" })}
    >
      {copy.choose}
    </Link>
  );

  if (followed.length === 0) {
    return (
      <StatePanel title={copy.emptyTitle} text={copy.emptyText}>
        {settingsLink}
      </StatePanel>
    );
  }

  const result = await getArticleList({
    locale,
    categoryIds: followed,
    page,
    limit: NEWS_PAGE_SIZE,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <ul aria-label={copy.followedLabel} className="flex flex-wrap gap-2">
          {categories.categories
            .filter((category) => followed.includes(category.id))
            .map((category) => (
              <li key={category.id}>
                <Link
                  href={categoryPath(locale, category.slug)}
                  className="border-line/80 bg-surface/60 text-muted hover:border-accent/50 hover:text-foreground inline-flex rounded-full border px-3 py-1 text-xs transition-colors"
                >
                  {category.name}
                </Link>
              </li>
            ))}
        </ul>
        {settingsLink}
      </div>

      {result.status === "unavailable" ? (
        unavailable
      ) : result.articles.length === 0 ? (
        <StatePanel title={copy.noArticlesTitle} text={copy.noArticlesText} />
      ) : (
        <>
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
            labels={news.list}
            buildHref={(target) => accountListHref(locale, "feed", target)}
          />
        </>
      )}
    </div>
  );
}
