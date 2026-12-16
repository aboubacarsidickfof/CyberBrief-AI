import { ArrowRight, Clock, Info, Newspaper } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { SectionHeading } from "@/components/ui/section-heading";
import type { Dictionary } from "@/lib/i18n/dictionaries";

type NewsSectionProps = {
  content: Dictionary["home"]["news"];
};

/**
 * Aperçu du centre de news. Tant qu'aucun article réel n'est publié, la
 * section affiche un état vide explicite — jamais de contenu de démonstration.
 */
export function NewsSection({ content }: NewsSectionProps) {
  return (
    <section id="actualites" aria-labelledby="news-title" className="relative scroll-mt-24">
      <div className="mx-auto w-full max-w-7xl px-5 pb-20 sm:px-8 sm:pb-28">
        <SectionHeading
          id="news-title"
          eyebrow={content.eyebrow}
          title={content.title}
          description={content.description}
        />

        <div className="border-line/80 bg-surface/40 relative mt-10 overflow-hidden rounded-3xl border">
          <div
            aria-hidden="true"
            className="bg-grid-fade pointer-events-none absolute inset-0 opacity-70"
          />
          <div
            aria-hidden="true"
            className="bg-accent/10 pointer-events-none absolute -top-32 left-1/2 h-64 w-[36rem] -translate-x-1/2 rounded-full blur-3xl"
          />

          <div className="relative flex flex-col items-center px-6 py-16 text-center sm:px-12 sm:py-20">
            <div className="border-line bg-surface-elevated text-accent-strong relative flex size-16 items-center justify-center rounded-2xl border shadow-xl shadow-black/30">
              <Newspaper className="size-7" aria-hidden="true" />
              <span className="border-line bg-background absolute -right-1.5 -bottom-1.5 flex size-6 items-center justify-center rounded-full border">
                <Clock className="text-muted size-3.5" aria-hidden="true" />
              </span>
            </div>

            <Badge className="mt-7">
              <span aria-hidden="true" className="bg-accent-strong size-1.5 rounded-full" />
              {content.emptyBadge}
            </Badge>

            <h3 className="mt-5 max-w-xl text-xl font-semibold tracking-tight text-balance sm:text-2xl">
              {content.emptyTitle}
            </h3>
            <p className="text-muted mt-3 max-w-2xl text-sm leading-relaxed text-pretty sm:text-base">
              {content.emptyText}
            </p>

            <ol className="mt-9 flex w-full max-w-3xl flex-col items-stretch justify-center gap-2 sm:flex-row sm:items-center sm:gap-3">
              {content.flow.map((step, index) => (
                <li key={step} className="flex items-center justify-center gap-3">
                  <span className="border-line/80 bg-background/70 text-foreground/90 flex items-center gap-2.5 rounded-full border px-4 py-2 text-xs font-medium">
                    <span className="text-accent-strong font-mono text-[10px]">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    {step}
                  </span>
                  {index < content.flow.length - 1 ? (
                    <ArrowRight
                      className="text-muted/60 hidden size-4 shrink-0 sm:block"
                      aria-hidden="true"
                    />
                  ) : null}
                </li>
              ))}
            </ol>

            <p className="text-muted/80 mt-8 flex items-center gap-2 text-xs">
              <Info className="size-3.5 shrink-0" aria-hidden="true" />
              {content.emptyFootnote}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
