import { CircleAlert, CircleCheck, Info } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type AlertTone = "error" | "success" | "info";

type FormAlertProps = {
  tone: AlertTone;
  children: ReactNode;
  className?: string;
};

const toneClasses: Record<AlertTone, string> = {
  error: "border-red-400/30 bg-red-500/10 text-red-100",
  success: "border-emerald-400/30 bg-emerald-500/10 text-emerald-100",
  info: "border-accent/35 bg-accent/10 text-foreground/90",
};

const toneIcons = {
  error: CircleAlert,
  success: CircleCheck,
  info: Info,
} satisfies Record<AlertTone, typeof CircleAlert>;

/** Bandeau de retour utilisateur accessible (erreur, succès ou information). */
export function FormAlert({ tone, children, className }: FormAlertProps) {
  const Icon = toneIcons[tone];

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm leading-relaxed",
        toneClasses[tone],
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
