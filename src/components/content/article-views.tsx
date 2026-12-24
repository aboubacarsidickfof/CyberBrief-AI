import { ArrowLeft, CalendarDays, Clock, ExternalLink, Lock, RefreshCw } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { ArticleCard } from "@/components/content/article-card";
import { BookmarkButton } from "@/components/content/bookmark-button";
import { ReadingTracker } from "@/components/content/reading-tracker";
import { StatePanel } from "@/components/content/state-panel";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/dal";
import { authPath, withNextParam } from "@/lib/auth/paths";
import { fillTemplate, formatContentDate } from "@/lib/content/format";
import { articlePath, categoryPath, newsPath, pricingPath } from "@/lib/content/paths";
import { localizedPath, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { publicPageMetadata } from "@/lib/seo";
import { isValidContentSlug } from "@/lib/validation/content";
import {
  getArticleBySlug,
  getRelatedArticles,
  type ArticleCard as ArticleCardData,
  type ArticleDetail as ArticleDetailData,
} from "@/server/queries/news";
import { isBookmarked } from "@/server/queries/reading-list";
import type { UserRole } from "@/types/database";

const DEEP_ANALYSIS_ROLES: readonly UserRole[] = ["pro", "business", "admin"];

export async function articlePageMetadata(locale: Locale, slug: string): Promise<Metadata> {
  if (!isValidContentSlug(slug)) {
    notFound();
  }

  const dict = getDictionary(locale);
  const fallbackPath = articlePath(locale, slug);
  const languages = {
    fr: articlePath("fr", slug),
    en: articlePath("en", slug),
  };

  const result = await getArticleBySlug({
    slug,
    locale,
    includeDeepAnalysis: false,
  });

  if (result.status === "not_found") {
    notFound();
  }

  if (result.status === "unavailable") {
    return publicPageMetadata({
      locale,
      title: dict.news.metadataTitle,
      description: dict.news.description,
      path: fallbackPath,
      languages,
    });
  }

  const article = result.article;

  return publicPageMetadata({
    locale,
    title: article.title,
    description: article.summary,
    path: articlePath(locale, article.slug),
    languages: {
      fr: articlePath("fr", article.slug),
      en: articlePath("en", article.slug),
    },
    article: {
      publishedTime: article.publishedAt,
      modifiedTime: article.updatedAt,
    },
    imageUrl: article.imageUrl,
    imageAlt: article.title,
  });
}

export function ArticlePageView({ locale, slug }: { locale: Locale; slug: string }) {
  return (
    <main id="main" className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-4xl px-5 py-14 sm:px-8 sm:py-20">
        <Suspense fallback={<ArticlePageSkeleton />}>
          <ArticleDetailContent locale={locale} slug={slug} />
        </Suspense>
      </div>
    </main>
  );
}

export function ArticlePageSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-5 motion-safe:animate-pulse">
      <div className="bg-surface-elevated h-4 w-52 rounded-md" />
      <div className="bg-surface-elevated h-10 w-4/5 rounded-lg" />
      <div className="bg-surface-elevated h-5 w-full rounded-md" />
      <div className="bg-surface-elevated h-5 w-2/3 rounded-md" />
      <div className="bg-surface-elevated mt-8 h-40 w-full rounded-2xl" />
      <div className="bg-surface-elevated mt-8 h-64 w-full rounded-2xl" />
    </div>
  );
}

async function ArticleDetailContent({ locale, slug }: { locale: Locale; slug: string }) {
  if (!isValidContentSlug(slug)) {
    notFound();
  }

  const dict = getDictionary(locale);
  const user = await getCurrentUser();
  const includeDeepAnalysis = user ? DEEP_ANALYSIS_ROLES.includes(user.role) : false;

  const result = await getArticleBySlug({
    slug,
    locale,
    includeDeepAnalysis,
  });

  if (result.status === "not_found") {
    notFound();
  }

  if (result.status === "unavailable") {
    return (
      <StatePanel
        tone="error"
        title={dict.article.unavailableTitle}
        text={dict.article.unavailableText}
      />
    );
  }

  const article = result.article;
  const primaryCategory = article.categories[0] ?? null;
  const saved = user ? await isBookmarked(user.id, article.id) : false;
  let relatedArticles: ArticleCardData[] = [];

  if (primaryCategory) {
    const relatedResult = await getRelatedArticles({
      locale,
      categorySlug: primaryCategory.slug,
      excludeId: article.id,
      limit: 3,
    });

    if (relatedResult.status === "ok") {
      relatedArticles = relatedResult.articles;
    }
  }

  const publishedLabel = formatContentDate(article.publishedAt, locale);
  const updatedLabel = formatContentDate(article.updatedAt, locale);
  const originalLanguageLabel =
    dict.article.originalLanguages[
      article.contentLocale as keyof typeof dict.article.originalLanguages
    ] ?? article.contentLocale.toUpperCase();

  return (
    <ArticleDetail
      article={article}
      dict={dict}
      locale={locale}
      relatedArticles={relatedArticles}
      publishedLabel={publishedLabel}
      updatedLabel={updatedLabel}
      originalLanguageLabel={originalLanguageLabel}
      reader={user ? { saved } : null}
    />
  );
}

type ArticleDetailProps = {
  article: ArticleDetailData;
  dict: Dictionary;
  locale: Locale;
  relatedArticles: ArticleCardData[];
  publishedLabel: string | null;
  updatedLabel: string | null;
  originalLanguageLabel: string;
  /** `null` pour un visiteur non connecté. */
  reader: { saved: boolean } | null;
};

function ArticleDetail({
  article,
  dict,
  locale,
  relatedArticles,
  publishedLabel,
  updatedLabel,
  originalLanguageLabel,
  reader,
}: ArticleDetailProps) {
  return (
    <article className="space-y-10">
      <nav
        aria-label={dict.common.breadcrumbLabel}
        className="text-muted flex flex-wrap items-center gap-2 text-xs"
      >
        <Link href={localizedPath(locale)} className="hover:text-foreground transition-colors">
          {dict.article.breadcrumbHome}
        </Link>
        <span aria-hidden="true">/</span>
        <Link href={newsPath(locale)} className="hover:text-foreground transition-colors">
          {dict.article.breadcrumbNews}
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-foreground/80 line-clamp-1">
          {article.title}
        </span>
      </nav>

      <header>
        <div className="flex flex-wrap items-center gap-2">
          {article.isFeatured ? <Badge>{dict.news.card.featured}</Badge> : null}
          {article.criticality ? (
            <Badge tone="neutral">{dict.news.criticality[article.criticality]}</Badge>
          ) : null}
          {article.isPremium ? <Badge tone="neutral">{dict.news.card.premium}</Badge> : null}
          {article.isFallback ? (
            <Badge tone="neutral">{dict.news.card.originalVersion}</Badge>
          ) : null}
        </div>

        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-4xl lg:text-[2.75rem] lg:leading-[1.08]">
          {article.title}
        </h1>

        {article.summary ? (
          <p className="text-muted mt-4 text-base leading-relaxed sm:text-lg">{article.summary}</p>
        ) : null}

        <div className="text-muted mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          {publishedLabel ? (
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="size-3.5" aria-hidden="true" />
              {dict.article.publishedOn} {publishedLabel}
            </span>
          ) : null}
          {/* La publication modifie aussi la ligne : ne rien signaler le jour même. */}
          {updatedLabel && updatedLabel !== publishedLabel ? (
            <span className="inline-flex items-center gap-1.5">
              <RefreshCw className="size-3.5" aria-hidden="true" />
              {dict.article.updatedOn} {updatedLabel}
            </span>
          ) : null}
          {article.readingMinutes !== null ? (
            <span className="inline-flex items-center gap-1.5">
              <Clock className="size-3.5" aria-hidden="true" />
              {article.readingMinutes} {dict.article.readingTimeSuffix}
            </span>
          ) : null}
        </div>

        {article.categories.length > 0 ? (
          <ul className="mt-4 flex flex-wrap gap-2">
            {article.categories.map((category) => (
              <li key={category.slug}>
                <Link
                  href={categoryPath(locale, category.slug)}
                  className="border-line/80 bg-surface/60 text-muted hover:border-accent/50 hover:text-foreground inline-flex rounded-full border px-3 py-1 font-mono text-[11px] tracking-[0.12em] uppercase transition-colors"
                >
                  {category.name}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}

        {article.sourceUrl ? (
          <p className="mt-5 text-sm">
            <a
              href={article.sourceUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="text-accent-strong hover:text-foreground inline-flex items-center gap-1.5 transition-colors"
            >
              {dict.article.sourceLabel}
              {article.sourceName ? ` · ${article.sourceName}` : ""}
              <ExternalLink className="size-3.5" aria-hidden="true" />
              <span className="sr-only"> {dict.common.newTab}</span>
            </a>
          </p>
        ) : null}

        <div className="mt-6">
          <BookmarkButton
            articleId={article.id}
            saved={reader?.saved ?? false}
            {...(reader
              ? {}
              : {
                  loginHref: withNextParam(
                    authPath(locale, "login"),
                    articlePath(locale, article.slug),
                  ),
                })}
            copy={dict.article.bookmark}
            errors={dict.dashboard.errors}
          />
        </div>
        {reader ? <ReadingTracker articleId={article.id} /> : null}
      </header>

      {article.isFallback ? (
        <StatePanel
          title={dict.news.card.originalVersion}
          text={fillTemplate(dict.article.originalVersionNotice, {
            language: originalLanguageLabel,
          })}
        />
      ) : null}

      {article.technicalAnalysis ? (
        <section aria-labelledby="article-technical-analysis">
          <h2 id="article-technical-analysis" className="text-2xl font-semibold tracking-tight">
            {dict.article.technicalAnalysisTitle}
          </h2>
          <p className="text-foreground/90 mt-4 leading-relaxed whitespace-pre-line">
            {article.technicalAnalysis}
          </p>
        </section>
      ) : null}

      {article.confirmedFacts.length > 0 ? (
        <section aria-labelledby="article-confirmed-facts">
          <h2 id="article-confirmed-facts" className="text-2xl font-semibold tracking-tight">
            {dict.article.confirmedFactsTitle}
          </h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed sm:text-base">
            {article.confirmedFacts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {article.hypotheses.length > 0 ? (
        <section aria-labelledby="article-hypotheses">
          <h2 id="article-hypotheses" className="text-2xl font-semibold tracking-tight">
            {dict.article.hypothesesTitle}
          </h2>
          <ul className="text-muted mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed sm:text-base">
            {article.hypotheses.map((hypothesis) => (
              <li key={hypothesis}>{hypothesis}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {article.potentialImpacts.length > 0 ? (
        <section aria-labelledby="article-impacts">
          <h2 id="article-impacts" className="text-2xl font-semibold tracking-tight">
            {dict.article.impactTitle}
          </h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed sm:text-base">
            {article.potentialImpacts.map((impact) => (
              <li key={impact}>{impact}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {article.affectedAudiences.length > 0 ? (
        <section aria-labelledby="article-audiences">
          <h2 id="article-audiences" className="text-2xl font-semibold tracking-tight">
            {dict.article.audiencesTitle}
          </h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed sm:text-base">
            {article.affectedAudiences.map((audience) => (
              <li key={audience}>{audience}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {article.defensiveRecommendations.length > 0 ? (
        <section aria-labelledby="article-recommendations">
          <h2 id="article-recommendations" className="text-2xl font-semibold tracking-tight">
            {dict.article.recommendationsTitle}
          </h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed sm:text-base">
            {article.defensiveRecommendations.map((recommendation) => (
              <li key={recommendation}>{recommendation}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {article.deepAnalysis ? (
        <section
          aria-labelledby="article-deep-analysis"
          className="border-line/80 bg-surface/40 rounded-2xl border p-6"
        >
          <h2 id="article-deep-analysis" className="text-2xl font-semibold tracking-tight">
            {dict.article.deepAnalysisTitle}
          </h2>
          <p className="text-foreground/90 mt-4 leading-relaxed whitespace-pre-line">
            {article.deepAnalysis}
          </p>
        </section>
      ) : article.deepAnalysisLocked ? (
        <section
          aria-labelledby="article-deep-analysis-locked"
          className="border-line/80 bg-surface/40 rounded-2xl border p-6"
        >
          <Lock className="text-accent-strong size-5" aria-hidden="true" />
          <h2
            id="article-deep-analysis-locked"
            className="mt-3 text-xl font-semibold tracking-tight"
          >
            {dict.article.deepAnalysisLockedTitle}
          </h2>
          <p className="text-muted mt-2 text-sm leading-relaxed">
            {dict.article.deepAnalysisLockedText}
          </p>
          <Link
            href={pricingPath(locale)}
            className={buttonVariants({ size: "sm", className: "mt-4" })}
          >
            {dict.article.deepAnalysisLockedLink}
          </Link>
        </section>
      ) : null}

      {article.glossary.length > 0 ? (
        <section aria-labelledby="article-glossary">
          <h2 id="article-glossary" className="text-2xl font-semibold tracking-tight">
            {dict.article.glossaryTitle}
          </h2>
          <dl className="mt-4 space-y-4">
            {article.glossary.map((entry) => (
              <div key={entry.term} className="border-line/70 bg-surface/30 rounded-xl border p-4">
                <dt className="font-semibold">{entry.term}</dt>
                <dd className="text-muted mt-1 text-sm leading-relaxed">{entry.definition}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {article.references.length > 0 ? (
        <section aria-labelledby="article-references">
          <h2 id="article-references" className="text-2xl font-semibold tracking-tight">
            {dict.article.referencesTitle}
          </h2>
          <ul className="mt-4 space-y-2 text-sm">
            {article.references.map((reference) => (
              <li key={reference.url}>
                <a
                  href={reference.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="text-accent-strong hover:text-foreground inline-flex items-center gap-1.5 break-all transition-colors"
                >
                  {reference.label}
                  <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="sr-only"> {dict.common.newTab}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {relatedArticles.length > 0 ? (
        <section aria-labelledby="article-related">
          <h2 id="article-related" className="text-2xl font-semibold tracking-tight">
            {dict.article.relatedTitle}
          </h2>
          <ul className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {relatedArticles.map((related) => (
              <li key={related.id}>
                <ArticleCard article={related} locale={locale} dict={dict} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <footer className="border-line/60 border-t pt-8">
        <Link
          href={newsPath(locale)}
          className={buttonVariants({ variant: "secondary", size: "sm" })}
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          {dict.article.backToNews}
        </Link>
      </footer>
    </article>
  );
}
