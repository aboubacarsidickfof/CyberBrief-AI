import "server-only";

import { Bell } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { accountPath } from "@/lib/auth/paths";
import { fillTemplate } from "@/lib/content/format";
import type { Locale } from "@/lib/i18n/config";
import { countUnreadNotifications } from "@/server/queries/alerts";

type NotificationBellProps = {
  locale: Locale;
  userId: string;
  variant: "desktop" | "mobile";
  labels: { notifications: string; unreadNotifications: string };
};

export async function NotificationBell({ locale, userId, variant, labels }: NotificationBellProps) {
  const unread = await countUnreadNotifications(userId);
  const label =
    unread > 0 ? fillTemplate(labels.unreadNotifications, { count: unread }) : labels.notifications;

  return (
    <Link
      href={accountPath(locale, "notifications")}
      aria-label={label}
      className={buttonVariants(
        variant === "desktop"
          ? { variant: "ghost", size: "sm", className: "px-2.5" }
          : { variant: "secondary", size: "md", className: "w-full" },
      )}
    >
      <Bell className="size-4" aria-hidden="true" />
      {variant === "mobile" ? labels.notifications : null}
      {unread > 0 ? (
        <span className="bg-accent min-w-5 rounded-full px-1.5 py-0.5 text-center text-[11px] leading-none font-semibold text-white">
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
