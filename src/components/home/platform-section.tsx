import {
  BrainCircuit,
  Bug,
  Inbox,
  Info,
  Languages,
  ShieldCheck,
  UserRoundCheck,
  type LucideIcon,
} from "lucide-react";

import { SectionHeading } from "@/components/ui/section-heading";
import type { Dictionary } from "@/lib/i18n/dictionaries";

const featureIcons: LucideIcon[] = [
  Inbox,
  Bug,
  BrainCircuit,
  UserRoundCheck,
  Languages,
  ShieldCheck,
];

type PlatformSectionProps = {
  content: Dictionary["home"]["platform"];
};

/** Présentation des capacités de la plateforme, sans métrique inventée. */
export function PlatformSection({ content }: PlatformSectionProps) {
  return (
    <section id="plateforme" aria-labelledby="platform-title" className="relative scroll-mt-24">
      <div className="mx-auto w-full max-w-7xl px-5 py-20 sm:px-8 sm:py-28">
        <SectionHeading
          id="platform-title"
          eyebrow={content.eyebrow}
          title={content.title}
          description={content.description}
        />

        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {content.features.map((feature, index) => {
            const Icon = featureIcons[index] ?? ShieldCheck;

            return (
              <li
                key={feature.title}
                className="group border-line/80 bg-surface/50 hover:border-accent/40 hover:bg-surface relative overflow-hidden rounded-2xl border p-6 transition-colors duration-300"
              >
                <span
                  aria-hidden="true"
                  className="via-accent/60 absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
                />
                <span className="border-line bg-surface-elevated text-accent-strong group-hover:border-accent/40 mb-5 inline-flex size-11 items-center justify-center rounded-xl border transition-colors">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <h3 className="text-base font-semibold tracking-tight">{feature.title}</h3>
                <p className="text-muted mt-2.5 text-sm leading-relaxed">{feature.description}</p>
              </li>
            );
          })}
        </ul>

        <p className="border-line/70 bg-surface/40 text-muted mt-6 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs leading-relaxed sm:items-center">
          <Info className="text-accent-strong mt-0.5 size-4 shrink-0 sm:mt-0" aria-hidden="true" />
          <span>{content.note}</span>
        </p>
      </div>
    </section>
  );
}
