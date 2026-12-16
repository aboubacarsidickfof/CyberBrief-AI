import { ArrowRight } from "lucide-react";

import { PipelinePanel } from "@/components/home/pipeline-panel";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { Dictionary } from "@/lib/i18n/dictionaries";

type HeroProps = {
  content: Dictionary["home"]["hero"];
};

/** Section d'accueil : promesse, appels à l'action et aperçu du pipeline. */
export function Hero({ content }: HeroProps) {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden">
      <div aria-hidden="true" className="bg-grid pointer-events-none absolute inset-0" />
      <div
        aria-hidden="true"
        className="animate-glow bg-accent/20 pointer-events-none absolute -top-56 left-1/2 h-[36rem] w-[64rem] -translate-x-1/2 rounded-full blur-[140px]"
      />
      <div
        aria-hidden="true"
        className="from-background pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t to-transparent"
      />

      <div className="relative mx-auto grid w-full max-w-7xl items-center gap-14 px-5 pt-14 pb-16 sm:px-8 sm:pt-20 sm:pb-24 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-16 lg:pt-24 lg:pb-28">
        <div className="max-w-2xl">
          <div className="animate-rise">
            <Badge>
              <span className="relative flex size-1.5" aria-hidden="true">
                <span className="bg-accent absolute inline-flex size-full animate-ping rounded-full opacity-70 motion-reduce:hidden" />
                <span className="bg-accent relative inline-flex size-1.5 rounded-full" />
              </span>
              {content.badge}
            </Badge>
          </div>

          <h1
            id="hero-title"
            className="animate-rise mt-7 text-[2.6rem] leading-[1.04] font-semibold tracking-tight text-balance [animation-delay:80ms] sm:text-6xl lg:text-[3.75rem] xl:text-[4.1rem]"
          >
            <span className="block">{content.titleLine1}</span>{" "}
            <span className="from-accent-strong via-accent-strong to-accent bg-gradient-to-r bg-clip-text text-transparent">
              {content.titleLine2}
            </span>
          </h1>

          <p className="text-muted animate-rise mt-6 max-w-xl text-base leading-relaxed [animation-delay:160ms] sm:text-lg">
            {content.lead}
          </p>

          <div className="animate-rise mt-9 flex flex-wrap items-center gap-3 [animation-delay:240ms]">
            <a href="#plateforme" className={buttonVariants({ size: "lg" })}>
              {content.primaryCta}
              <ArrowRight className="size-4" aria-hidden="true" />
            </a>
            <a href="#methode" className={buttonVariants({ variant: "secondary", size: "lg" })}>
              {content.secondaryCta}
            </a>
          </div>
        </div>

        <div className="animate-rise w-full max-w-xl [animation-delay:200ms] lg:max-w-none lg:justify-self-end">
          <PipelinePanel content={content.panel} />
        </div>
      </div>
    </section>
  );
}
