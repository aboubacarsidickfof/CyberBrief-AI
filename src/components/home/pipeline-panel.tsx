import {
  BrainCircuit,
  Layers,
  LockKeyhole,
  Radar,
  ShieldCheck,
  UserRoundCheck,
  type LucideIcon,
} from "lucide-react";

import type { Dictionary } from "@/lib/i18n/dictionaries";

const stepIcons: LucideIcon[] = [Radar, Layers, BrainCircuit, UserRoundCheck];

type PipelinePanelProps = {
  content: Dictionary["home"]["hero"]["panel"];
};

/**
 * Aperçu du pipeline de publication : décrit le parcours réellement prévu
 * (collecte → déduplication → analyse IA → revue humaine). Aucune donnée
 * éditoriale fictive n'est affichée.
 */
export function PipelinePanel({ content }: PipelinePanelProps) {
  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className="bg-accent/10 absolute -inset-5 -z-10 rounded-[2rem] blur-2xl"
      />
      <div className="border-line/80 bg-surface/80 overflow-hidden rounded-2xl border shadow-2xl shadow-black/50 backdrop-blur">
        <div className="border-line/70 bg-surface-elevated/60 flex items-center justify-between gap-3 border-b px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span aria-hidden="true" className="flex items-center gap-1.5">
              <span className="bg-line size-2.5 rounded-full" />
              <span className="bg-line size-2.5 rounded-full" />
              <span className="bg-accent size-2.5 rounded-full" />
            </span>
            <p className="text-muted truncate font-mono text-[11px] tracking-wide">
              {content.filename}
            </p>
          </div>
          <span className="border-accent/30 bg-accent/10 text-accent-strong hidden items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-medium tracking-wide whitespace-nowrap uppercase sm:inline-flex">
            <LockKeyhole className="size-3" aria-hidden="true" />
            {content.humanBadge}
          </span>
        </div>

        <div className="p-5 sm:p-6">
          <h2 className="text-sm font-semibold tracking-tight">{content.title}</h2>

          <ol className="mt-5">
            {content.steps.map((step, index) => {
              const Icon = stepIcons[index] ?? ShieldCheck;
              const isLast = index === content.steps.length - 1;

              return (
                <li key={step.title} className="relative flex gap-4 pb-6 last:pb-0">
                  {!isLast ? (
                    <span
                      aria-hidden="true"
                      className="bg-line/80 absolute top-11 bottom-0 left-5 w-px"
                    />
                  ) : null}
                  <span
                    className={
                      isLast
                        ? "bg-accent-deep border-accent-deep relative z-10 flex size-10 shrink-0 items-center justify-center rounded-xl border text-white shadow-[0_0_28px_-6px_rgba(47,107,255,0.9)]"
                        : "border-line bg-surface-elevated text-accent-strong relative z-10 flex size-10 shrink-0 items-center justify-center rounded-xl border"
                    }
                  >
                    <Icon className="size-[1.1rem]" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 pt-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-muted font-mono text-[10px] tracking-[0.16em]">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <h3 className="text-sm font-semibold tracking-tight">{step.title}</h3>
                    </div>
                    <p className="text-muted mt-1 text-sm leading-relaxed">{step.text}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="border-line/70 bg-background/40 text-muted flex items-center gap-2 border-t px-5 py-3.5 text-xs">
          <ShieldCheck className="text-accent-strong size-4 shrink-0" aria-hidden="true" />
          {content.footer}
        </div>
      </div>
    </div>
  );
}
