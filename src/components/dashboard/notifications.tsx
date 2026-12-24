import "server-only";

import Link from "next/link";

import { criticalityClasses } from "@/components/content/article-card";
import { Pagination } from "@/components/content/pagination";
import { StatePanel } from "@/components/content/state-panel";
import { NotificationForm, NotificationLink } from "@/components/dashboard/alert-forms";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/dal";
import { accountPath } from "@/lib/auth/paths";
import { fillTemplate, formatContentDate } from "@/lib/content/format";
import { accountListHref, articlePath } from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import { parsePageNumber } from "@/lib/validation/content";
import { countUnreadNotifications, getNotifications } from "@/server/queries/alerts";

const PAGE_SIZE = 20;

type NotificationsProps = {
  locale: Locale;
  dict: Dictionary;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function Notifications({ locale, dict, searchParams }: NotificationsProps) {
  const page = parsePageNumber((await searchParams).page);
  const user = await requireUser(locale, accountPath(locale, "notifications"));
  const [result, unread] = await Promise.all([
    getNotifications({ userId: user.id, locale, page, limit: PAGE_SIZE }),
    countUnreadNotifications(user.id),
  ]);
  const { dashboard, news } = dict;
  const copy = dashboard.notifications;
  const errors = dashboard.alerts.errors;

  if (result.status === "unavailable") {
    return (
      <StatePanel
        tone="error"
        title={dashboard.unavailableTitle}
        text={dashboard.unavailableText}
      />
    );
  }

  if (result.entries.length === 0) {
    return (
      <StatePanel title={copy.emptyTitle} text={copy.emptyText}>
        <Link
          href={accountPath(locale, "alerts")}
          className={buttonVariants({ variant: "secondary", size: "sm" })}
        >
          {copy.manageAlerts}
        </Link>
      </StatePanel>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <p className="text-muted max-w-2xl text-sm leading-relaxed">{copy.description}</p>
        {unread > 0 ? (
          <NotificationForm intent="read_all" label={copy.readAll} errors={errors} />
        ) : null}
      </div>

      <ul className="space-y-3">
        {result.entries.map(({ id, alertName, createdAt, isRead, article }) => (
          <li
            key={id}
            className={cn(
              "bg-background/40 flex flex-wrap items-start justify-between gap-3 rounded-2xl border p-4",
              isRead ? "border-line/70" : "border-accent/50",
            )}
          >
            <div className="min-w-0 flex-1 basis-56">
              <NotificationLink
                notificationId={id}
                isRead={isRead}
                href={articlePath(locale, article.slug)}
              >
                {article.title}
              </NotificationLink>
              <p className="text-muted mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                {isRead ? null : <Badge>{copy.unread}</Badge>}
                {alertName ? (
                  <span className="min-w-0 break-words">
                    {fillTemplate(copy.fromAlert, { name: alertName })}
                  </span>
                ) : null}
                <span>{formatContentDate(createdAt, locale)}</span>
                {article.criticality ? (
                  <Badge tone="neutral" className={criticalityClasses[article.criticality]}>
                    {news.criticality[article.criticality]}
                  </Badge>
                ) : null}
              </p>
            </div>
            <div className="flex flex-wrap gap-1">
              {isRead ? null : (
                <NotificationForm
                  notificationId={id}
                  intent="read"
                  label={copy.read}
                  accessibleLabel={fillTemplate(copy.readLabel, { title: article.title })}
                  errors={errors}
                />
              )}
              <NotificationForm
                notificationId={id}
                intent="remove"
                label={dashboard.remove}
                accessibleLabel={fillTemplate(copy.removeLabel, { title: article.title })}
                errors={errors}
              />
            </div>
          </li>
        ))}
      </ul>

      <Pagination
        page={result.page}
        totalPages={result.totalPages}
        labels={news.list}
        buildHref={(target) => accountListHref(locale, "notifications", target)}
      />
    </div>
  );
}
