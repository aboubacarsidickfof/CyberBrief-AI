import "server-only";

import Link from "next/link";

import { criticalityClasses } from "@/components/content/article-card";
import { Pagination } from "@/components/content/pagination";
import { StatePanel } from "@/components/content/state-panel";
import { ClearHistoryForm, RemoveEntryForm } from "@/components/dashboard/reading-list-forms";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/dal";
import { accountPath, type AccountRouteKey } from "@/lib/auth/paths";
import { fillTemplate, formatContentDate } from "@/lib/content/format";
import { accountListHref, articlePath, newsPath } from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { parsePageNumber } from "@/lib/validation/content";
import { getReadingList, type ReadingListEntry } from "@/server/queries/reading-list";

const PAGE_SIZE = 20;
const RECENT_SIZE = 3;

type ListProps = { locale: Locale; dict: Dictionary; list: AccountRouteKey };

type ReadingListProps = ListProps & {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Liste complète et paginée des favoris ou de l'historique. */
export async function ReadingList({ locale, dict, list, searchParams }: ReadingListProps) {
  const page = parsePageNumber((await searchParams).page);
  const user = await requireUser(locale, accountPath(locale, list));
  const result = await getReadingList({ list, userId: user.id, locale, page, limit: PAGE_SIZE });
  const { dashboard, news } = dict;
  const copy = dashboard[list];

  if (result.status === "unavailable") {
    return (
      <StatePanel
        tone="error"
        title={dashboard.unavailableTitle}
        text={dashboard.unavailableText}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <p className="text-muted max-w-2xl text-sm leading-relaxed">{copy.description}</p>
        {list === "history" && result.total > 0 ? (
          <ClearHistoryForm copy={dashboard.history} errors={dashboard.errors} />
        ) : null}
      </div>

      {result.entries.length === 0 ? (
        <StatePanel title={copy.emptyTitle} text={copy.emptyText}>
          <Link
            href={newsPath(locale)}
            className={buttonVariants({ variant: "secondary", size: "sm" })}
          >
            {dashboard.browseNews}
          </Link>
        </StatePanel>
      ) : (
        <Entries locale={locale} dict={dict} list={list} entries={result.entries} />
      )}

      <Pagination
        page={result.page}
        totalPages={result.totalPages}
        labels={news.list}
        buildHref={(target) => accountListHref(locale, list, target)}
      />
    </div>
  );
}

/** Aperçu du tableau de bord : derniers favoris ou dernières lectures. */
export async function RecentEntries({
  locale,
  dict,
  list,
  userId,
}: ListProps & { userId: string }) {
  const result = await getReadingList({ list, userId, locale, page: 1, limit: RECENT_SIZE });
  const { dashboard } = dict;
  const copy = dashboard[list];
  const titleId = `dashboard-${list}-title`;

  return (
    <section
      aria-labelledby={titleId}
      className="border-line/80 bg-surface/70 rounded-3xl border p-6 backdrop-blur sm:p-7"
    >
      <div className="mb-5 flex items-center justify-between gap-3">
        <h3 id={titleId} className="text-foreground text-base font-semibold">
          {copy.title}
        </h3>
        {result.status === "ok" && result.total > 0 ? (
          <Link
            href={accountPath(locale, list)}
            className="text-accent-strong hover:text-foreground text-sm transition-colors"
          >
            {fillTemplate(copy.viewAll, { total: result.total })}
          </Link>
        ) : null}
      </div>
      {result.status === "unavailable" ? (
        <p role="alert" className="text-muted text-sm">
          {dashboard.unavailableText}
        </p>
      ) : result.entries.length === 0 ? (
        <p className="text-muted text-sm leading-relaxed">{copy.emptyText}</p>
      ) : (
        <Entries locale={locale} dict={dict} list={list} entries={result.entries} compact />
      )}
    </section>
  );
}

function Entries({
  locale,
  dict,
  list,
  entries,
  compact = false,
}: ListProps & { entries: ReadingListEntry[]; compact?: boolean }) {
  const { dashboard, news } = dict;

  return (
    <ul className="space-y-3">
      {entries.map(({ article, date }) => (
        <li
          key={article.id}
          className="border-line/70 bg-background/40 flex flex-wrap items-start justify-between gap-3 rounded-2xl border p-4"
        >
          <div className="min-w-0 flex-1 basis-56">
            <Link
              href={articlePath(locale, article.slug)}
              className="hover:text-accent-strong font-medium text-balance transition-colors"
            >
              {article.title}
            </Link>
            <p className="text-muted mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
              <span>
                {fillTemplate(dashboard[list].dateLabel, {
                  date: formatContentDate(date, locale) ?? "",
                })}
              </span>
              {article.criticality ? (
                <Badge tone="neutral" className={criticalityClasses[article.criticality]}>
                  {news.criticality[article.criticality]}
                </Badge>
              ) : null}
            </p>
          </div>
          {compact ? null : (
            <RemoveEntryForm
              list={list}
              articleId={article.id}
              label={dashboard.remove}
              accessibleLabel={fillTemplate(dashboard[list].removeLabel, { title: article.title })}
              errors={dashboard.errors}
            />
          )}
        </li>
      ))}
    </ul>
  );
}
