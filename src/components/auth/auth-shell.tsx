import { ArrowLeft, KeyRound } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { localizedPath, type Locale } from "@/lib/i18n/config";

type AuthShellProps = {
  locale: Locale;
  eyebrow: string;
  title: string;
  subtitle: string;
  backHomeLabel: string;
  children: ReactNode;
};

/** Habillage visuel commun aux pages d'authentification. */
export function AuthShell({
  locale,
  eyebrow,
  title,
  subtitle,
  backHomeLabel,
  children,
}: AuthShellProps) {
  return (
    <main
      id="main"
      className="relative isolate flex flex-1 items-center justify-center overflow-hidden px-5 py-12 sm:px-8 sm:py-16"
    >
      <div aria-hidden="true" className="bg-grid-fade pointer-events-none absolute inset-0 -z-10" />
      <div
        aria-hidden="true"
        className="bg-accent/15 pointer-events-none absolute top-0 left-1/2 -z-10 h-72 w-[min(42rem,90vw)] -translate-x-1/2 rounded-full blur-3xl"
      />

      <div className="w-full max-w-md">
        <section
          aria-labelledby="auth-title"
          className="border-line/80 bg-surface/70 rounded-3xl border p-6 shadow-[0_30px_80px_-40px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:p-8"
        >
          <p className="text-accent-strong flex items-center gap-2 font-mono text-[11px] tracking-[0.16em] uppercase">
            <KeyRound className="size-3.5" aria-hidden="true" />
            {eyebrow}
          </p>
          <h1
            id="auth-title"
            className="text-foreground mt-3 text-2xl font-semibold tracking-tight sm:text-3xl"
          >
            {title}
          </h1>
          <p className="text-muted mt-2 text-sm leading-relaxed">{subtitle}</p>

          <div className="mt-7">{children}</div>
        </section>

        <div className="mt-6 text-center">
          <Link
            href={localizedPath(locale)}
            className="text-muted hover:text-foreground inline-flex items-center gap-2 text-sm transition-colors"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {backHomeLabel}
          </Link>
        </div>
      </div>
    </main>
  );
}

/** État de chargement discret affiché pendant la vérification de session. */
export function AuthFormSkeleton({ label }: { label: string }) {
  return (
    <div role="status" className="space-y-4">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="space-y-4">
        <div className="space-y-2">
          <div className="bg-surface-elevated h-4 w-24 rounded-md" />
          <div className="bg-surface-elevated h-11 w-full rounded-xl" />
        </div>
        <div className="space-y-2">
          <div className="bg-surface-elevated h-4 w-28 rounded-md" />
          <div className="bg-surface-elevated h-11 w-full rounded-xl" />
        </div>
        <div className="bg-surface-elevated h-12 w-full rounded-full motion-safe:animate-pulse" />
      </div>
    </div>
  );
}
