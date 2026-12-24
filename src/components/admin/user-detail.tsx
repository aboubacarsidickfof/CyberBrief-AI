import "server-only";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Panel } from "@/components/admin/panel";
import { RoleForm } from "@/components/admin/role-form";
import { StatePanel } from "@/components/content/state-panel";
import { requireAdmin } from "@/lib/auth/dal";
import { formatContentDate, formatContentDateTime } from "@/lib/content/format";
import { adminUserPath, adminUsersHref } from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { UUID_PATTERN } from "@/lib/validation/admin";
import { getAdminUser } from "@/server/queries/admin-users";

type UserDetailProps = { locale: Locale; dict: Dictionary; params: Promise<{ id: string }> };

export async function UserDetail({ locale, dict, params }: UserDetailProps) {
  const { id } = await params;
  const admin = await requireAdmin(locale, adminUserPath(locale, id));
  const result = UUID_PATTERN.test(id)
    ? await getAdminUser(id)
    : ({ status: "not_found" } as const);

  if (result.status === "not_found") {
    notFound();
  }

  if (result.status === "unavailable") {
    return (
      <StatePanel
        tone="error"
        title={dict.admin.unavailableTitle}
        text={dict.admin.unavailableText}
      />
    );
  }

  const { user, subscription, history } = result.detail;
  const copy = dict.admin.users;
  const { roles } = dict.auth;
  const roleName = (role: string) => roles[role as keyof typeof roles] ?? role;
  const periodEnd = formatContentDate(subscription?.current_period_end ?? null, locale);

  return (
    <div className="max-w-2xl space-y-6">
      <Link
        href={adminUsersHref(locale)}
        className="text-muted hover:text-foreground inline-flex items-center gap-1.5 text-sm transition-colors"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {copy.back}
      </Link>
      <header>
        <h2 className="text-xl font-semibold break-words">{user.display_name ?? copy.unnamed}</h2>
        <p className="text-muted mt-1 text-sm break-words">
          {user.email ?? "—"} · {copy.registeredOn}{" "}
          {formatContentDate(user.created_at, locale) ?? "—"}
        </p>
      </header>

      <Panel title={copy.role}>
        {user.user_id === admin.id ? (
          <>
            <p className="text-foreground font-medium">{roles[user.role]}</p>
            <p className="text-muted">{copy.self}</p>
          </>
        ) : (
          <RoleForm
            userId={user.user_id}
            version={user.role_updated_at}
            role={user.role}
            copy={copy}
            roles={roles}
          />
        )}
      </Panel>

      <Panel title={copy.subscription}>
        {subscription ? (
          <p className="text-foreground">
            {roles[subscription.plan]} · {copy.subscriptionStatus[subscription.status]}
            {periodEnd
              ? ` · ${subscription.cancel_at_period_end ? copy.endsOn : copy.renewsOn} ${periodEnd}`
              : ""}
          </p>
        ) : (
          <p className="text-foreground">{copy.noSubscription}</p>
        )}
        <p className="text-muted">{copy.subscriptionHint}</p>
      </Panel>

      <Panel title={copy.history}>
        {history.length === 0 ? (
          <p className="text-muted">{copy.historyEmpty}</p>
        ) : (
          <ol className="space-y-3">
            {history.map((entry) => (
              <li key={entry.id}>
                <p className="text-foreground">
                  {roleName(entry.from)} → {roleName(entry.to)}
                </p>
                <p className="text-muted text-xs">
                  {entry.actorName ?? dict.admin.review.unknownActor} ·{" "}
                  {formatContentDateTime(entry.created_at, locale)}
                </p>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </div>
  );
}
