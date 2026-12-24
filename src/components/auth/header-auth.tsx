import "server-only";

import { LayoutDashboard } from "lucide-react";
import Link from "next/link";

import { NotificationBell } from "@/components/auth/notification-bell";
import { SignOutForm } from "@/components/auth/sign-out-form";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/dal";
import { authPath } from "@/lib/auth/paths";
import type { Locale } from "@/lib/i18n/config";

export type HeaderAuthLabels = {
  login: string;
  signup: string;
  dashboard: string;
  logout: string;
  notifications: string;
  unreadNotifications: string;
};

type HeaderAuthProps = {
  locale: Locale;
  variant: "desktop" | "mobile";
  labels: HeaderAuthLabels;
};

/**
 * Emplacement d'authentification de l'en-tête (composant serveur).
 * La session est lue derrière une frontière Suspense pour ne pas bloquer le
 * rendu statique de l'en-tête.
 */
export async function HeaderAuth({ locale, variant, labels }: HeaderAuthProps) {
  const user = await getCurrentUser();

  if (variant === "desktop") {
    return (
      <div className="hidden items-center gap-1.5 lg:flex">
        {user ? (
          <>
            <NotificationBell locale={locale} userId={user.id} variant={variant} labels={labels} />
            <Link
              href={authPath(locale, "dashboard")}
              title={labels.dashboard}
              className={buttonVariants({ variant: "ghost", size: "sm", className: "px-2.5" })}
            >
              <LayoutDashboard className="size-4" aria-hidden="true" />
              <span className="sr-only xl:not-sr-only">{labels.dashboard}</span>
            </Link>
            <SignOutForm locale={locale} label={labels.logout} variant="header" />
          </>
        ) : (
          <>
            <Link
              href={authPath(locale, "login")}
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              {labels.login}
            </Link>
            <Link href={authPath(locale, "signup")} className={buttonVariants({ size: "sm" })}>
              {labels.signup}
            </Link>
          </>
        )}
      </div>
    );
  }

  if (user) {
    return (
      <div className="space-y-2">
        <Link
          href={authPath(locale, "dashboard")}
          className={buttonVariants({
            variant: "secondary",
            size: "md",
            className: "w-full",
          })}
        >
          <LayoutDashboard className="size-4" aria-hidden="true" />
          {labels.dashboard}
        </Link>
        <NotificationBell locale={locale} userId={user.id} variant={variant} labels={labels} />
        <SignOutForm locale={locale} label={labels.logout} variant="mobile" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-2">
      <Link
        href={authPath(locale, "login")}
        className={buttonVariants({
          variant: "secondary",
          size: "md",
          className: "w-full",
        })}
      >
        {labels.login}
      </Link>
      <Link
        href={authPath(locale, "signup")}
        className={buttonVariants({ size: "md", className: "w-full" })}
      >
        {labels.signup}
      </Link>
    </div>
  );
}
