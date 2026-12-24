import "server-only";

import Link from "next/link";
import type { ReactNode } from "react";

import { linkClassName } from "@/components/auth/form-styles";
import { Pagination } from "@/components/content/pagination";
import { StatePanel } from "@/components/content/state-panel";
import { Badge } from "@/components/ui/badge";
import { requireAdmin } from "@/lib/auth/dal";
import { fillTemplate, formatContentDateTime } from "@/lib/content/format";
import { adminArticlePath, adminMonitoringHref } from "@/lib/content/paths";
import { safeHttpsUrl } from "@/lib/content/structure";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import {
  MONITORING_VIEWS,
  parseMonitoringFilters,
  type MonitoringFilters,
  type MonitoringView,
} from "@/lib/validation/admin-monitoring";
import type { SearchParamsRecord } from "@/lib/validation/content";
import {
  getMonitoringRows,
  getMonthlyAiCost,
  getNewsletterStats,
  type MonitoringRows,
} from "@/server/queries/admin-monitoring";

type MonitoringProps = {
  locale: Locale;
  dict: Dictionary;
  searchParams: Promise<SearchParamsRecord>;
};

type MonitoringCopy = Dictionary["admin"]["monitoring"];

const WARNING_PERCENT = 80;

export async function AdminMonitoring({ locale, dict, searchParams }: MonitoringProps) {
  const filters = parseMonitoringFilters(await searchParams);
  await requireAdmin(locale, adminMonitoringHref(locale, filters));

  const [cost, newsletter, result] = await Promise.all([
    getMonthlyAiCost(),
    getNewsletterStats(),
    getMonitoringRows(filters),
  ]);
  const copy = dict.admin.monitoring;

  return (
    <div className="space-y-8">
      <UsagePanel {...cost} copy={copy.usage} locale={locale} />
      <NewsletterPanel stats={newsletter} copy={copy.newsletter} locale={locale} />

      <div className="space-y-4">
        <FilterLinks
          label={copy.viewsLabel}
          links={(Object.keys(MONITORING_VIEWS) as MonitoringView[]).map((view) => ({
            key: view,
            label: copy.views[view],
            href: adminMonitoringHref(locale, parseMonitoringFilters({ view })),
            isCurrent: view === filters.view,
          }))}
        />
        <FilterLinks
          label={copy.statusLabel}
          links={MONITORING_VIEWS[filters.view].map((status) => ({
            key: status,
            label: copy.status[status],
            href: adminMonitoringHref(
              locale,
              parseMonitoringFilters({ view: filters.view, status }),
            ),
            isCurrent: status === filters.status,
          }))}
        />
      </div>

      {!result ? (
        <StatePanel
          tone="error"
          title={dict.admin.unavailableTitle}
          text={dict.admin.unavailableText}
        />
      ) : result.rows.length === 0 ? (
        <StatePanel title={copy.emptyTitle} text={copy.emptyText[filters.view]} />
      ) : (
        <ul className="border-line/80 divide-line/60 divide-y overflow-hidden rounded-2xl border">
          <Rows result={result} copy={copy} locale={locale} />
        </ul>
      )}

      {result ? (
        <Pagination
          page={filters.page}
          totalPages={result.totalPages}
          labels={dict.news.list}
          buildHref={(page) =>
            adminMonitoringHref(locale, { ...filters, page } as MonitoringFilters)
          }
        />
      ) : null}
    </div>
  );
}

function formatUsd(value: number, locale: Locale, digits = 2): string {
  return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: digits,
  }).format(value);
}

function UsagePanel({
  usage,
  budgetUsd,
  copy,
  locale,
}: Awaited<ReturnType<typeof getMonthlyAiCost>> & {
  copy: MonitoringCopy["usage"];
  locale: Locale;
}) {
  // Arrondi vers le bas : 100 % n'apparaît que si le plafond est atteint.
  const percent = usage ? Math.floor((usage.totalUsd / budgetUsd) * 100) : 0;
  const notice = !usage
    ? copy.unavailable
    : usage.totalUsd >= budgetUsd
      ? copy.exceeded
      : percent >= WARNING_PERCENT
        ? copy.warning
        : null;

  return (
    <section className="border-line/80 bg-surface/40 space-y-4 rounded-2xl border p-5 sm:p-7">
      <h2 className="text-base font-semibold">{copy.title}</h2>
      {usage ? (
        <>
          <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
            <p>
              <span className="text-3xl font-semibold tracking-tight">
                {formatUsd(usage.totalUsd, locale)}
              </span>{" "}
              <span className="text-muted text-sm">
                {fillTemplate(copy.of, { budget: formatUsd(budgetUsd, locale) })}
              </span>
            </p>
            <p className="text-muted text-sm">
              {copy.analyses} : {usage.analyses} · {copy.failures} : {usage.failures}
            </p>
          </div>
          <div className="space-y-1.5">
            <div aria-hidden="true" className="bg-line/60 h-2 overflow-hidden rounded-full">
              <div
                className={cn("h-full rounded-full", notice ? "bg-red-400" : "bg-accent")}
                style={{ width: `${Math.min(percent, 100)}%` }}
              />
            </div>
            <p className="text-muted text-xs">{fillTemplate(copy.used, { percent })}</p>
          </div>
        </>
      ) : null}
      {notice ? (
        <p role="status" className="text-sm text-red-300">
          {notice}
        </p>
      ) : null}
    </section>
  );
}

function NewsletterPanel({
  stats,
  copy,
  locale,
}: {
  stats: Awaited<ReturnType<typeof getNewsletterStats>>;
  copy: MonitoringCopy["newsletter"];
  locale: Locale;
}) {
  return (
    <section className="border-line/80 bg-surface/40 space-y-2 rounded-2xl border p-5 sm:p-7">
      <h2 className="text-base font-semibold">{copy.title}</h2>
      {stats ? (
        <>
          <p className="text-sm">
            {fillTemplate(copy.subscribers, {
              confirmed: stats.confirmed,
              pending: stats.pending,
            })}
          </p>
          <p className="text-muted text-sm">
            {!stats.issue_slot
              ? copy.noIssue
              : stats.article_count === 0
                ? copy.emptyIssue
                : fillTemplate(copy.issue, {
                    date: formatContentDateTime(stats.issue_slot, locale) ?? "",
                    articles: stats.article_count,
                    sent: stats.sent,
                    rejected: stats.rejected,
                    remaining: stats.remaining,
                  })}
          </p>
        </>
      ) : (
        <p className="text-sm text-red-300">{copy.unavailable}</p>
      )}
    </section>
  );
}

function FilterLinks({
  label,
  links,
}: {
  label: string;
  links: { key: string; label: string; href: string; isCurrent: boolean }[];
}) {
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-2">
        {links.map((link) => (
          <li key={link.key}>
            <Link
              href={link.href}
              aria-current={link.isCurrent ? "true" : undefined}
              className={cn(
                "block rounded-full border px-4 py-1.5 text-sm transition-colors",
                link.isCurrent
                  ? "border-accent/40 bg-accent/10 text-foreground"
                  : "border-line/80 text-muted hover:text-foreground",
              )}
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Rows({
  result,
  copy,
  locale,
}: {
  result: MonitoringRows;
  copy: MonitoringCopy;
  locale: Locale;
}) {
  switch (result.view) {
    case "items":
      return result.rows.map((item) => {
        const url = safeHttpsUrl(item.canonical_url);

        return (
          <Row
            key={item.id}
            title={item.title ?? copy.untitled}
            status={copy.status[item.isStuck ? "stuck" : item.status]}
            isAlert={item.isStuck || item.status === "failed"}
            details={[
              item.sourceName ?? copy.unknownSource,
              formatContentDateTime(item.received_at, locale),
              `${copy.attempts} : ${item.attempts}`,
            ]}
            error={item.error_message}
          >
            {item.article_id ? (
              <Link href={adminArticlePath(locale, item.article_id)} className={linkClassName}>
                {copy.openArticle}
              </Link>
            ) : null}
            {url ? (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className={linkClassName}
              >
                {copy.openSource}
              </a>
            ) : null}
          </Row>
        );
      });
    case "analyses":
      return result.rows.map((analysis) => (
        <Row
          key={analysis.id}
          title={
            analysis.level === "translation" ? copy.translation : (analysis.title ?? copy.untitled)
          }
          status={copy.status[analysis.status]}
          isAlert={analysis.status === "failed"}
          details={[
            formatContentDateTime(analysis.created_at, locale),
            `${copy.model} : ${analysis.model ?? "—"}`,
            `${copy.cost} : ${
              analysis.estimated_cost_usd === null
                ? copy.unknownCost
                : formatUsd(Number(analysis.estimated_cost_usd), locale, 6)
            }`,
            `${copy.tokens} : ${(analysis.input_tokens ?? 0) + (analysis.output_tokens ?? 0)}`,
          ]}
          error={analysis.error_message}
        >
          {analysis.article_id ? (
            <Link href={adminArticlePath(locale, analysis.article_id)} className={linkClassName}>
              {copy.openArticle}
            </Link>
          ) : null}
        </Row>
      ));
    case "logs":
      return result.rows.map((log) => (
        <Row
          key={log.id}
          title={log.message ?? log.workflow_name}
          status={copy.status[log.status]}
          isAlert={log.status === "failed" || log.status === "partial"}
          details={[
            log.workflow_name,
            ...(log.step ? [log.step] : []),
            ...(log.sourceName ? [log.sourceName] : []),
            formatContentDateTime(log.created_at, locale),
            `${copy.run} : ${log.run_id}`,
          ]}
          error={null}
        >
          {log.error_details ? (
            <details className="w-full">
              <summary className="text-muted cursor-pointer">{copy.details}</summary>
              <pre className="border-line/70 bg-background/40 mt-2 max-h-64 overflow-auto rounded-xl border p-3 text-xs break-words whitespace-pre-wrap">
                {JSON.stringify(log.error_details, null, 2)}
              </pre>
            </details>
          ) : null}
        </Row>
      ));
  }
}

function Row({
  title,
  status,
  isAlert,
  details,
  error,
  children,
}: {
  title: string;
  status: string;
  isAlert: boolean;
  details: string[];
  error: string | null;
  children: ReactNode;
}) {
  return (
    <li className="bg-surface/40 space-y-2 px-5 py-4 text-sm">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <p className="text-foreground min-w-0 font-medium break-words">{title}</p>
        <Badge
          tone="neutral"
          className={isAlert ? "shrink-0 border-red-400/40 text-red-300" : "shrink-0"}
        >
          {status}
        </Badge>
      </div>
      <p className="text-muted text-xs break-words">{details.join(" · ")}</p>
      {error ? <p className="break-words text-red-300">{error}</p> : null}
      <div className="flex flex-wrap gap-4 text-xs empty:hidden">{children}</div>
    </li>
  );
}
