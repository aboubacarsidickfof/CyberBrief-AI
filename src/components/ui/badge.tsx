import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type BadgeProps = {
  children: ReactNode;
  tone?: "accent" | "neutral";
  className?: string;
};

/** Pastille de libellé courte (monospace, majuscules espacées). */
export function Badge({ children, tone = "accent", className }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1 font-mono text-[11px] leading-none font-medium tracking-[0.14em] uppercase",
        tone === "accent"
          ? "border-accent/30 bg-accent/10 text-accent-strong"
          : "border-line/80 bg-surface/60 text-muted",
        className,
      )}
    >
      {children}
    </span>
  );
}
