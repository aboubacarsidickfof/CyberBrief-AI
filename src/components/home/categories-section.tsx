import {
  Biohazard,
  BrainCircuit,
  Bug,
  Cloud,
  CodeXml,
  Crosshair,
  Database,
  Factory,
  Network,
  PackageCheck,
  Scale,
  Siren,
  type LucideIcon,
} from "lucide-react";

import { SectionHeading } from "@/components/ui/section-heading";
import type { Dictionary } from "@/lib/i18n/dictionaries";

const categoryIcons: Record<string, LucideIcon> = {
  vulnerabilities: Bug,
  "ransomware-malware": Biohazard,
  "threat-actors": Crosshair,
  network: Network,
  cloud: Cloud,
  application: CodeXml,
  "supply-chain": PackageCheck,
  ai: BrainCircuit,
  "data-privacy": Database,
  industrial: Factory,
  regulation: Scale,
  "incident-response": Siren,
};

type CategoriesSectionProps = {
  content: Dictionary["home"]["categories"];
};

/** Les douze domaines couverts par la veille (catégories de contenu). */
export function CategoriesSection({ content }: CategoriesSectionProps) {
  return (
    <section id="categories" aria-labelledby="categories-title" className="relative scroll-mt-24">
      <div className="mx-auto w-full max-w-7xl px-5 pb-20 sm:px-8 sm:pb-28">
        <SectionHeading
          id="categories-title"
          eyebrow={content.eyebrow}
          title={content.title}
          description={content.description}
        />

        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {content.items.map((category) => {
            const Icon = categoryIcons[category.id] ?? Bug;

            return (
              <li
                key={category.id}
                className="group border-line/80 bg-surface/40 hover:border-accent/35 hover:bg-surface/70 flex gap-4 rounded-2xl border p-5 transition-colors duration-300"
              >
                <span className="border-accent/20 bg-accent/10 text-accent-strong group-hover:border-accent/40 flex size-10 shrink-0 items-center justify-center rounded-lg border transition-colors">
                  <Icon className="size-[1.1rem]" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-[0.95rem] font-semibold tracking-tight">{category.name}</h3>
                  <p className="text-muted mt-1.5 text-sm leading-relaxed">
                    {category.description}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
