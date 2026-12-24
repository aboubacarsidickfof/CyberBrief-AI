import "server-only";

import Link from "next/link";

import { inputClassName } from "@/components/auth/form-styles";
import { Pagination } from "@/components/content/pagination";
import { StatePanel } from "@/components/content/state-panel";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { requireAdmin } from "@/lib/auth/dal";
import { formatContentDate } from "@/lib/content/format";
import { adminUserPath, adminUsersHref } from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { ASSIGNABLE_ROLES, parseUserFilters } from "@/lib/validation/admin-users";
import type { SearchParamsRecord } from "@/lib/validation/content";
import { listAdminUsers } from "@/server/queries/admin-users";

type AdminUserListProps = {
  locale: Locale;
  dict: Dictionary;
  searchParams: Promise<SearchParamsRecord>;
};

const labelClassName = "text-muted mb-1.5 block font-mono text-[11px] tracking-[0.14em] uppercase";

export async function AdminUserList({ locale, dict, searchParams }: AdminUserListProps) {
  const filters = parseUserFilters(await searchParams);
  await requireAdmin(locale, adminUsersHref(locale, filters));

  const result = await listAdminUsers(filters);
  const copy = dict.admin.users;

  return (
    <div className="space-y-8">
      <form
        // Les champs non contrôlés reprennent les filtres de l'URL après navigation.
        key={adminUsersHref(locale, filters)}
        method="get"
        action={adminUsersHref(locale)}
        aria-label={copy.filtersLabel}
        className="border-line/80 bg-surface/40 grid items-end gap-4 rounded-2xl border p-5 sm:grid-cols-[2fr_1fr_auto]"
      >
        <div>
          <label htmlFor="user-q" className={labelClassName}>
            {copy.searchLabel}
          </label>
          <input
            id="user-q"
            name="q"
            type="search"
            maxLength={120}
            defaultValue={filters.q ?? ""}
            className={inputClassName}
          />
        </div>
        <div>
          <label htmlFor="user-role" className={labelClassName}>
            {copy.role}
          </label>
          <select
            id="user-role"
            name="role"
            defaultValue={filters.role ?? ""}
            className={inputClassName}
          >
            <option value="">{copy.allRoles}</option>
            {ASSIGNABLE_ROLES.map((role) => (
              <option key={role} value={role}>
                {dict.auth.roles[role]}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className={buttonVariants()}>
          {dict.news.filters.submit}
        </button>
      </form>

      {result.status === "unavailable" ? (
        <StatePanel
          tone="error"
          title={dict.admin.unavailableTitle}
          text={dict.admin.unavailableText}
        />
      ) : result.users.length === 0 ? (
        <StatePanel title={copy.emptyTitle} text={copy.emptyText} />
      ) : (
        <div>
          <p className="text-muted font-mono text-xs tracking-[0.14em] uppercase">
            {result.total} {result.total === 1 ? copy.resultsOne : copy.resultsMany}
          </p>
          <ul className="border-line/80 divide-line/60 mt-4 divide-y overflow-hidden rounded-2xl border">
            {result.users.map((user) => (
              <li key={user.user_id}>
                <Link
                  href={adminUserPath(locale, user.user_id)}
                  className="bg-surface/40 hover:bg-surface-elevated flex flex-col gap-3 px-5 py-4 transition-colors sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="text-foreground block font-medium break-words">
                      {user.display_name ?? copy.unnamed}
                    </span>
                    <span className="text-muted mt-1 block text-xs break-words">
                      {user.email ?? "—"} · {copy.registeredOn}{" "}
                      {formatContentDate(user.created_at, locale) ?? "—"}
                    </span>
                  </span>
                  <Badge tone={user.role === "admin" ? "accent" : "neutral"} className="shrink-0">
                    {dict.auth.roles[user.role]}
                  </Badge>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {result.status === "ok" ? (
        <Pagination
          page={filters.page}
          totalPages={result.totalPages}
          labels={dict.news.list}
          buildHref={(page) => adminUsersHref(locale, { ...filters, page })}
        />
      ) : null}
    </div>
  );
}
