import "server-only";

import { ArrowLeft, ExternalLink } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ArticleReviewForm } from "@/components/admin/article-review-form";
import { Panel } from "@/components/admin/panel";
import { StatusBadge } from "@/components/admin/status-badge";
import { linkClassName } from "@/components/auth/form-styles";
import { StatePanel } from "@/components/content/state-panel";
import { requireAdmin } from "@/lib/auth/dal";
import { contentLanguageLabel, formatContentDateTime } from "@/lib/content/format";
import {
  adminArticlePath,
  adminPath,
  adminTranslationPath,
  articlePath,
} from "@/lib/content/paths";
import { safeHttpsUrl } from "@/lib/content/structure";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { allowedIntents, toFormValues, UUID_PATTERN } from "@/lib/validation/admin";
import { getAdminArticle, type AdminHistoryEntry } from "@/server/queries/admin-articles";

type ArticleReviewProps = { locale: Locale; dict: Dictionary; id: string };

export async function ArticleReview({ locale, dict, id }: ArticleReviewProps) {
  await requireAdmin(locale, adminArticlePath(locale, id));

  if (!UUID_PATTERN.test(id)) {
    notFound();
  }

  const result = await getAdminArticle(id, locale);

  if (result.status === "not_found") {
    notFound();
  }

  if (result.status === "unavailable") {
    return (
      <StatePanel
        tone="error"
        title={dict.admin.unavailableTitle}
        text={dict.admin.unavailableText}
      />
    );
  }

  const { article, translation, categories, selectedCategoryIds, cveIds, unknowns, history } =
    result.detail;
  const copy = dict.admin.review;
  const sourceUrl = safeHttpsUrl(article.source_url);

  return (
    <div className="space-y-8">
      <header className="space-y-4">
        <Link
          href={adminPath(locale)}
          className="text-muted hover:text-foreground inline-flex items-center gap-1.5 text-sm transition-colors"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {copy.back}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-balance break-words sm:text-3xl">
          {article.title}
        </h1>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <StatusBadge status={article.status} dict={dict} />
          {article.status === "published" ? (
            <Link href={articlePath(locale, article.slug)} className={linkClassName}>
              {copy.viewPublic}
            </Link>
          ) : null}
        </div>
      </header>

      <ArticleReviewForm
        articleId={article.id}
        version={article.updated_at}
        status={article.status}
        intents={allowedIntents(article.status)}
        values={toFormValues(article)}
        criticality={article.criticality}
        isPremium={article.is_premium}
        categories={categories}
        selectedCategoryIds={selectedCategoryIds}
        copy={copy}
        criticalityCopy={dict.news.criticality}
      >
        <Panel title={copy.sourceTitle}>
          <p className="text-foreground font-medium break-words">{article.original_title}</p>
          <p className="text-muted text-xs">
            {article.source_name ? `${article.source_name} · ` : ""}
            {copy.sourceLanguage} :{" "}
            {contentLanguageLabel(article.original_locale, dict.article.originalLanguages)}
          </p>
          {sourceUrl ? (
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className={`${linkClassName} inline-flex items-center gap-1.5`}
            >
              {copy.openSource}
              <ExternalLink className="size-3.5" aria-hidden="true" />
              <span className="sr-only"> {dict.common.newTab}</span>
            </a>
          ) : null}
          {article.original_summary ? (
            <p className="text-foreground/90 whitespace-pre-line">{article.original_summary}</p>
          ) : null}
          {article.original_content ? (
            <>
              <div
                tabIndex={0}
                role="region"
                aria-label={copy.sourceTitle}
                className="border-line/70 bg-background/40 text-foreground/90 max-h-96 overflow-y-auto rounded-xl border p-3 break-words whitespace-pre-line"
              >
                {article.original_content}
              </div>
              <p className="text-muted text-xs">{copy.sourceTruncated}</p>
            </>
          ) : article.original_summary ? null : (
            <p className="text-muted">{copy.noSourceText}</p>
          )}
        </Panel>

        <Panel title={dict.admin.translation.title}>
          <p className={translation?.isStale ? "text-amber-200" : "text-foreground/90"}>
            {translation
              ? translation.isStale
                ? dict.admin.translation.stale
                : dict.admin.translation.status[translation.status]
              : dict.admin.translation.none}
          </p>
          <Link href={adminTranslationPath(locale, article.id)} className={linkClassName}>
            {translation ? dict.admin.translation.open : dict.admin.translation.prepare}
          </Link>
        </Panel>

        {cveIds.length > 0 ? (
          <Panel title={copy.cveTitle}>
            <p className="font-mono text-xs leading-relaxed">{cveIds.join(", ")}</p>
          </Panel>
        ) : null}

        {unknowns.length > 0 ? (
          <Panel title={copy.unknownsTitle}>
            <ul className="text-foreground/90 list-disc space-y-1 pl-4">
              {unknowns.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </Panel>
        ) : null}

        <Panel title={copy.historyTitle}>
          {history.length === 0 ? (
            <p className="text-muted">{copy.historyEmpty}</p>
          ) : (
            <ol className="space-y-3">
              {history.map((entry) => (
                <HistoryItem key={entry.id} entry={entry} copy={copy} locale={locale} />
              ))}
            </ol>
          )}
        </Panel>
      </ArticleReviewForm>
    </div>
  );
}

function HistoryItem({
  entry,
  copy,
  locale,
}: {
  entry: AdminHistoryEntry;
  copy: Dictionary["admin"]["review"];
  locale: Locale;
}) {
  const label = copy.history[entry.action as keyof typeof copy.history] ?? entry.action;
  return (
    <li>
      <p className="text-foreground">{label}</p>
      <p className="text-muted text-xs">
        {entry.actorName ?? copy.unknownActor} · {formatContentDateTime(entry.created_at, locale)}
      </p>
      {entry.reason ? <p className="text-foreground/90 mt-1">{entry.reason}</p> : null}
    </li>
  );
}
