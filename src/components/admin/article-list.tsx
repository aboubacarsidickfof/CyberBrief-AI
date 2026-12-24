import "server-only";

import Link from "next/link";

import { StatusBadge } from "@/components/admin/status-badge";
import { inputClassName } from "@/components/auth/form-styles";
import { Pagination } from "@/components/content/pagination";
import { StatePanel } from "@/components/content/state-panel";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { requireAdmin } from "@/lib/auth/dal";
import { formatContentDate } from "@/lib/content/format";
import { adminArticlePath, adminListHref, adminPath } from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { ARTICLE_STATUSES, parseAdminFilters } from "@/lib/validation/admin";
import { criticalityLevels, type SearchParamsRecord } from "@/lib/validation/content";
import { listAdminArticles } from "@/server/queries/admin-articles";

type AdminArticleListProps = {
  locale: Locale;
  dict: Dictionary;
  searchParams: Promise<SearchParamsRecord>;
};

const labelClassName = "text-muted mb-1.5 block font-mono text-[11px] tracking-[0.14em] uppercase";

export async function AdminArticleList({ locale, dict, searchParams }: AdminArticleListProps) {
  const filters = parseAdminFilters(await searchParams);
  await requireAdmin(locale, adminListHref(locale, filters));

  const result = await listAdminArticles(filters);
  const copy = dict.admin.list;

  return (
    <div className="space-y-8">
      <form
        // Les champs non contrôlés reprennent les filtres de l'URL après navigation.
        key={adminListHref(locale, filters)}
        method="get"
        action={adminPath(locale)}
        aria-label={copy.filtersLabel}
        className="border-line/80 bg-surface/40 grid items-end gap-4 rounded-2xl border p-5 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto]"
      >
        <div>
          <label htmlFor="admin-q" className={labelClassName}>
            {dict.news.filters.searchLabel}
          </label>
          <input
            id="admin-q"
            name="q"
            type="search"
            maxLength={120}
            defaultValue={filters.q ?? ""}
            className={inputClassName}
          />
        </div>
        <div>
          <label htmlFor="admin-status" className={labelClassName}>
            {copy.statusLabel}
          </label>
          <select
            id="admin-status"
            name="status"
            defaultValue={filters.status}
            className={inputClassName}
          >
            {ARTICLE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {dict.admin.status[status]}
              </option>
            ))}
            <option value="all">{copy.allStatuses}</option>
          </select>
        </div>
        <div>
          <label htmlFor="admin-criticality" className={labelClassName}>
            {dict.news.filters.criticalityLabel}
          </label>
          <select
            id="admin-criticality"
            name="criticality"
            defaultValue={filters.criticality ?? ""}
            className={inputClassName}
          >
            <option value="">{dict.news.filters.allCriticalities}</option>
            {criticalityLevels.map((level) => (
              <option key={level} value={level}>
                {dict.news.criticality[level]}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className={buttonVariants()}>
          {dict.news.filters.submit}
        </button>
      </form>

      {result.status === "unavailable" ? (
        <StatePanel
          tone="error"
          title={dict.admin.unavailableTitle}
          text={dict.admin.unavailableText}
        />
      ) : result.articles.length === 0 ? (
        <StatePanel title={copy.emptyTitle} text={copy.emptyText} />
      ) : (
        <div>
          <p className="text-muted font-mono text-xs tracking-[0.14em] uppercase">
            {result.total} {result.total === 1 ? copy.resultsOne : copy.resultsMany}
          </p>
          <ul className="border-line/80 divide-line/60 mt-4 divide-y overflow-hidden rounded-2xl border">
            {result.articles.map((article) => (
              <li key={article.id}>
                <Link
                  href={adminArticlePath(locale, article.id)}
                  className="bg-surface/40 hover:bg-surface-elevated flex flex-col gap-3 px-5 py-4 transition-colors sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="text-foreground block font-medium break-words">
                      {article.title}
                    </span>
                    <span className="text-muted mt-1 block text-xs">
                      {article.source_name ?? copy.untitledSource} · {copy.receivedOn}{" "}
                      {formatContentDate(article.created_at, locale)}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-wrap gap-2">
                    {article.criticality ? (
                      <Badge tone="neutral">{dict.news.criticality[article.criticality]}</Badge>
                    ) : null}
                    {article.is_premium ? (
                      <Badge tone="neutral">{dict.news.card.premium}</Badge>
                    ) : null}
                    <StatusBadge status={article.status} dict={dict} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {result.status === "ok" ? (
        <Pagination
          page={filters.page}
          totalPages={result.totalPages}
          labels={dict.news.list}
          buildHref={(page) => adminListHref(locale, { ...filters, page })}
        />
      ) : null}
    </div>
  );
}
