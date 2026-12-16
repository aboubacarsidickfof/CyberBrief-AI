import { Check, ShieldCheck } from "lucide-react";

import { SectionHeading } from "@/components/ui/section-heading";
import type { Dictionary } from "@/lib/i18n/dictionaries";

type MethodSectionProps = {
  content: Dictionary["home"]["method"];
};

/** Méthode de traitement : parcours en quatre étapes et engagements. */
export function MethodSection({ content }: MethodSectionProps) {
  return (
    <section
      id="methode"
      aria-labelledby="method-title"
      className="border-line/60 bg-surface/15 scroll-mt-24 border-t"
    >
      <div className="mx-auto grid w-full max-w-7xl gap-12 px-5 py-20 sm:px-8 sm:py-28 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16">
        <div>
          <SectionHeading
            id="method-title"
            eyebrow={content.eyebrow}
            title={content.title}
            description={content.description}
          />

          <div className="border-line/80 bg-surface/60 mt-8 rounded-2xl border p-6">
            <h3 className="flex items-center gap-2 text-sm font-semibold tracking-tight">
              <ShieldCheck className="text-accent-strong size-4" aria-hidden="true" />
              {content.commitmentsTitle}
            </h3>
            <ul className="mt-4 space-y-3">
              {content.commitments.map((commitment) => (
                <li key={commitment} className="flex items-start gap-2.5">
                  <Check className="text-accent-strong mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span className="text-foreground/90 text-sm leading-relaxed">{commitment}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <ol className="lg:pt-2">
          {content.steps.map((step, index) => {
            const isLast = index === content.steps.length - 1;

            return (
              <li key={step.title} className="relative flex gap-5 pb-9 last:pb-0">
                {!isLast ? (
                  <span
                    aria-hidden="true"
                    className="bg-line/80 absolute top-12 bottom-1 left-[1.375rem] w-px"
                  />
                ) : null}
                <span className="border-line bg-surface-elevated text-accent-strong relative z-10 flex size-11 shrink-0 items-center justify-center rounded-xl border font-mono text-xs font-medium">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="pt-0.5">
                  <h3 className="text-lg font-semibold tracking-tight">{step.title}</h3>
                  <p className="text-muted mt-2 text-sm leading-relaxed sm:text-base">
                    {step.text}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
