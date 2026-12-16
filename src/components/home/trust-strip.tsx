import { Database, FileCheck, Globe, ShieldCheck, type LucideIcon } from "lucide-react";

import type { Dictionary } from "@/lib/i18n/dictionaries";

const trustIcons: LucideIcon[] = [Database, FileCheck, Globe, ShieldCheck];

type TrustStripProps = {
  items: Dictionary["home"]["trust"];
};

/** Bandeau des engagements structurants de la plateforme. */
export function TrustStrip({ items }: TrustStripProps) {
  return (
    <div className="border-line/60 bg-surface/15 border-y py-8">
      <div className="mx-auto w-full max-w-7xl px-5 sm:px-8">
        <ul className="border-line/70 bg-line/60 grid gap-px overflow-hidden rounded-2xl border sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item, index) => {
            const Icon = trustIcons[index] ?? ShieldCheck;

            return (
              <li key={item.title} className="bg-surface/40 flex items-start gap-3.5 px-5 py-5">
                <span className="border-line bg-background/70 text-accent-strong flex size-9 shrink-0 items-center justify-center rounded-lg border">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-medium tracking-tight">{item.title}</p>
                  <p className="text-muted mt-1 text-xs leading-relaxed">{item.text}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
