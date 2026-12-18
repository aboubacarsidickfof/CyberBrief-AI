import type { ReactNode } from "react";

import { AlertTriangle, Inbox } from "lucide-react";

type StatePanelProps = {
  title: string;
  text: string;
  tone?: "empty" | "error";
  children?: ReactNode;
};

/** Panneau d'état vide ou d'erreur, sans contenu de démonstration. */
export function StatePanel({ title, text, tone = "empty", children }: StatePanelProps) {
  const Icon = tone === "error" ? AlertTriangle : Inbox;

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className="border-line/80 bg-surface/40 relative overflow-hidden rounded-3xl border px-6 py-12 text-center sm:px-10"
    >
      <div
        aria-hidden="true"
        className="bg-grid-fade pointer-events-none absolute inset-0 opacity-60"
      />
      <div className="relative mx-auto flex max-w-lg flex-col items-center">
        <span className="border-accent/20 bg-accent/10 text-accent-strong flex size-11 items-center justify-center rounded-xl border">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <h2 className="mt-5 text-xl font-semibold tracking-tight">{title}</h2>
        <p className="text-muted mt-2 text-sm leading-relaxed">{text}</p>
        {children ? <div className="mt-5">{children}</div> : null}
      </div>
    </div>
  );
}
