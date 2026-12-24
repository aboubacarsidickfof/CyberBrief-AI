import "server-only";

import Link from "next/link";

import { StatePanel } from "@/components/content/state-panel";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { requireAdmin } from "@/lib/auth/dal";
import { adminCategoriesPath, adminCategoryPath } from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { listAdminCategories } from "@/server/queries/admin-categories";

export async function AdminCategoryList({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  await requireAdmin(locale, adminCategoriesPath(locale));

  const categories = await listAdminCategories();
  const copy = dict.admin.categories;

  if (!categories) {
    return (
      <StatePanel
        tone="error"
        title={dict.admin.unavailableTitle}
        text={dict.admin.unavailableText}
      />
    );
  }

  return (
    <div className="space-y-6">
      <Link href={adminCategoryPath(locale, "new")} className={buttonVariants()}>
        {copy.add}
      </Link>
      {categories.length === 0 ? (
        <StatePanel title={copy.emptyTitle} text={copy.emptyText} />
      ) : (
        <ul className="border-line/80 divide-line/60 divide-y overflow-hidden rounded-2xl border">
          {categories.map((category) => (
            <li key={category.id}>
              <Link
                href={adminCategoryPath(locale, category.id)}
                className="bg-surface/40 hover:bg-surface-elevated flex flex-col gap-3 px-5 py-4 transition-colors sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="min-w-0">
                  <span className="text-foreground block font-medium break-words">
                    {category.texts.fr?.name ?? category.slug}{" "}
                    <span className="text-muted font-mono text-xs font-normal">
                      {category.slug}
                    </span>
                  </span>
                  <span className="text-muted mt-1 block text-xs">
                    {copy.fields.sort_order} {category.sort_order} · {copy.english} :{" "}
                    {category.texts.en?.name ?? copy.missing}
                  </span>
                </span>
                <Badge tone={category.is_active ? "accent" : "neutral"} className="shrink-0">
                  {category.is_active ? copy.active : copy.inactive}
                </Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
