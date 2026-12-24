import "server-only";

import { CalendarDays, Mail, ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";

import { SignOutForm } from "@/components/auth/sign-out-form";
import { RecentEntries } from "@/components/dashboard/reading-list";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/dal";
import { authPath } from "@/lib/auth/paths";
import { adminPath } from "@/lib/content/paths";
import { localizedPath, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";

type DashboardContentProps = {
  locale: Locale;
  dict: Dictionary;
};

/**
 * Contenu protégé de l'espace personnel. La session est revérifiée ici via
 * le DAL : cacher ou rediriger côté proxy ne suffit jamais.
 */
export async function DashboardContent({ locale, dict }: DashboardContentProps) {
  const user = await requireUser(locale, authPath(locale, "dashboard"));
  const copy = dict.dashboard;
  const greetingName = user.displayName ?? copy.defaultName;
  const memberSince = user.createdAt
    ? new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", {
        dateStyle: "long",
      }).format(new Date(user.createdAt))
    : null;

  return (
    <div className="space-y-5">
      <section
        aria-labelledby="dashboard-greeting"
        className="border-line/80 bg-surface/70 rounded-3xl border p-6 backdrop-blur sm:p-8"
      >
        <h2
          id="dashboard-greeting"
          className="text-foreground text-2xl font-semibold tracking-tight sm:text-3xl"
        >
          {copy.greeting}, {greetingName}
        </h2>
        <p className="text-muted mt-2 max-w-2xl text-sm leading-relaxed sm:text-base">
          {copy.subtitle}
        </p>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <RecentEntries locale={locale} dict={dict} list="bookmarks" userId={user.id} />
        <RecentEntries locale={locale} dict={dict} list="history" userId={user.id} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section
          aria-labelledby="dashboard-account-title"
          className="border-line/80 bg-surface/70 rounded-3xl border p-6 backdrop-blur sm:p-7"
        >
          <h3 id="dashboard-account-title" className="text-foreground text-base font-semibold">
            {copy.accountTitle}
          </h3>
          <dl className="mt-5 space-y-4 text-sm">
            <div>
              <dt className="text-muted flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] uppercase">
                <Mail className="size-3.5" aria-hidden="true" />
                {copy.emailLabel}
              </dt>
              <dd className="text-foreground mt-1.5 break-all">{user.email ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-muted flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] uppercase">
                <ShieldCheck className="size-3.5" aria-hidden="true" />
                {copy.roleLabel}
              </dt>
              <dd className="mt-2">
                <Badge>{dict.auth.roles[user.role]}</Badge>
              </dd>
            </div>
            {memberSince ? (
              <div>
                <dt className="text-muted flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] uppercase">
                  <CalendarDays className="size-3.5" aria-hidden="true" />
                  {copy.memberSinceLabel}
                </dt>
                <dd className="text-foreground mt-1.5">{memberSince}</dd>
              </div>
            ) : null}
          </dl>
        </section>

        <section
          aria-labelledby="dashboard-session-title"
          className="border-line/80 bg-surface/70 flex flex-col rounded-3xl border p-6 backdrop-blur sm:p-7"
        >
          <h3 id="dashboard-session-title" className="text-foreground text-base font-semibold">
            {copy.sessionTitle}
          </h3>
          <p className="text-muted mt-2 text-sm leading-relaxed">{copy.sessionText}</p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            {user.role === "admin" ? (
              <Link href={adminPath(locale)} className={buttonVariants({ size: "md" })}>
                {dict.admin.dashboardLink}
              </Link>
            ) : null}
            <SignOutForm locale={locale} label={copy.logout} variant="page" />
            <Link
              href={localizedPath(locale)}
              className={buttonVariants({ variant: "ghost", size: "md" })}
            >
              {copy.homeLink}
            </Link>
          </div>
        </section>
      </div>

      <section
        aria-labelledby="dashboard-coming-title"
        className="border-line/80 bg-surface/70 rounded-3xl border p-6 backdrop-blur sm:p-7"
      >
        <h3
          id="dashboard-coming-title"
          className="text-foreground flex items-center gap-2 text-base font-semibold"
        >
          <Sparkles className="text-accent-strong size-4" aria-hidden="true" />
          {copy.comingTitle}
        </h3>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {copy.comingItems.map((item) => (
            <li
              key={item}
              className="border-line/70 bg-background/40 text-foreground/90 rounded-xl border px-4 py-3 text-sm"
            >
              {item}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** État de chargement du contenu protégé (vérification de session). */
export function DashboardSkeleton({ label }: { label: string }) {
  return (
    <div role="status" className="space-y-5">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="space-y-5">
        <div className="border-line/80 bg-surface/70 h-36 rounded-3xl border motion-safe:animate-pulse" />
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="border-line/80 bg-surface/70 h-56 rounded-3xl border motion-safe:animate-pulse" />
          <div className="border-line/80 bg-surface/70 h-56 rounded-3xl border motion-safe:animate-pulse" />
        </div>
      </div>
    </div>
  );
}
