import "server-only";

import Link from "next/link";

import { StatePanel } from "@/components/content/state-panel";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { requireAdmin } from "@/lib/auth/dal";
import { formatContentDate } from "@/lib/content/format";
import { adminSourcePath, adminSourcesPath } from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { listAdminSources } from "@/server/queries/admin-sources";

export async function AdminSourceList({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  await requireAdmin(locale, adminSourcesPath(locale));

  const sources = await listAdminSources();
  const copy = dict.admin.sources;

  if (!sources) {
    return (
      <StatePanel
        tone="error"
        title={dict.admin.unavailableTitle}
        text={dict.admin.unavailableText}
      />
    );
  }

  return (
    <div className="space-y-6">
      <Link href={adminSourcePath(locale, "new")} className={buttonVariants()}>
        {copy.add}
      </Link>
      {sources.length === 0 ? (
        <StatePanel title={copy.emptyTitle} text={copy.emptyText} />
      ) : (
        <ul className="border-line/80 divide-line/60 divide-y overflow-hidden rounded-2xl border">
          {sources.map((source) => (
            <li key={source.id}>
              <Link
                href={adminSourcePath(locale, source.id)}
                className="bg-surface/40 hover:bg-surface-elevated flex flex-col gap-3 px-5 py-4 transition-colors sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="min-w-0">
                  <span className="text-foreground block font-medium break-words">
                    {source.name}{" "}
                    <span className="text-muted font-mono text-xs font-normal">{source.slug}</span>
                  </span>
                  <span className="text-muted mt-1 block text-xs">
                    {copy.kinds[source.kind]}
                    {source.reliability
                      ? ` · ${copy.reliabilityShort} ${source.reliability}/5`
                      : ""}{" "}
                    · {copy.lastReceived} :{" "}
                    {formatContentDate(source.lastReceivedAt, locale) ?? copy.never}
                  </span>
                </span>
                <span className="flex shrink-0 flex-wrap items-center gap-3">
                  {source.recentFailures > 0 ? (
                    <span className="text-xs text-red-300">
                      {copy.failures} : {source.recentFailures}
                    </span>
                  ) : null}
                  <Badge tone={source.is_active ? "accent" : "neutral"}>
                    {source.is_active ? copy.active : copy.inactive}
                  </Badge>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
