import { ArrowRight, Clock } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { formatContentDate } from "@/lib/content/format";
import { articlePath, categoryPath } from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { ArticleCard as ArticleCardData } from "@/server/queries/news";
import type { CriticalityLevel } from "@/types/database";

export const criticalityClasses: Record<CriticalityLevel, string> = {
  low: "border-sky-400/30 bg-sky-400/10 text-sky-200",
  medium: "border-amber-400/30 bg-amber-400/10 text-amber-200",
  high: "border-orange-400/30 bg-orange-400/10 text-orange-200",
  critical: "border-red-400/30 bg-red-400/10 text-red-200",
};

type ArticleCardProps = {
  article: ArticleCardData;
  locale: Locale;
  dict: Dictionary;
};

/** Carte d'article publié (liste, catégorie, recherche, articles liés). */
export function ArticleCard({ article, locale, dict }: ArticleCardProps) {
  const href = articlePath(locale, article.slug);
  const publishedLabel = formatContentDate(article.publishedAt, locale);
  const primaryCategory = article.categories[0] ?? null;

  return (
    <article className="group border-line/80 bg-surface/40 hover:border-accent/35 hover:bg-surface/70 flex h-full flex-col rounded-2xl border p-5 transition-colors duration-300">
      <div className="flex flex-wrap items-center gap-2">
        {article.isFeatured ? <Badge>{dict.news.card.featured}</Badge> : null}
        {article.criticality ? (
          <Badge tone="neutral" className={criticalityClasses[article.criticality]}>
            {dict.news.criticality[article.criticality]}
          </Badge>
        ) : null}
        {article.isPremium ? <Badge tone="neutral">{dict.news.card.premium}</Badge> : null}
        {article.isFallback ? <Badge tone="neutral">{dict.news.card.originalVersion}</Badge> : null}
      </div>

      <h3 className="mt-4 text-lg leading-snug font-semibold tracking-tight text-balance">
        <Link href={href} className="hover:text-accent-strong transition-colors">
          {article.title}
        </Link>
      </h3>

      {article.summary ? (
        <p className="text-muted mt-2.5 line-clamp-3 text-sm leading-relaxed">{article.summary}</p>
      ) : null}

      {primaryCategory ? (
        <p className="mt-4">
          <Link
            href={categoryPath(locale, primaryCategory.slug)}
            className="text-accent-strong hover:text-foreground font-mono text-[11px] tracking-[0.14em] uppercase transition-colors"
          >
            {primaryCategory.name}
          </Link>
        </p>
      ) : null}

      <div className="border-line/60 mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-xs">
        <span className="text-muted inline-flex items-center gap-1.5">
          <Clock className="size-3.5" aria-hidden="true" />
          {publishedLabel ?? dict.news.card.originalVersion}
        </span>
        <Link
          href={href}
          className="text-accent-strong hover:text-foreground inline-flex items-center gap-1.5 font-medium transition-colors"
        >
          {dict.news.card.readMore}
          <ArrowRight
            className="size-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none"
            aria-hidden="true"
          />
        </Link>
      </div>
    </article>
  );
}
