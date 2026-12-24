import "server-only";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CategoryForm } from "@/components/admin/category-form";
import { StatePanel } from "@/components/content/state-panel";
import { requireAdmin } from "@/lib/auth/dal";
import { adminCategoriesPath, adminCategoryPath } from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { UUID_PATTERN } from "@/lib/validation/admin";
import { toCategoryFormValues } from "@/lib/validation/admin-categories";
import type { AdminCategoryRecord } from "@/server/admin/categories";
import { getAdminCategory } from "@/server/queries/admin-categories";

type CategoryEditorProps = {
  locale: Locale;
  dict: Dictionary;
  /** Absent : nouvelle catégorie. */
  params?: Promise<{ id: string }>;
};

export async function CategoryEditor({ locale, dict, params }: CategoryEditorProps) {
  const id = (await params)?.id;
  await requireAdmin(locale, adminCategoryPath(locale, id ?? "new"));

  let category: AdminCategoryRecord | null = null;

  if (id !== undefined) {
    const result = UUID_PATTERN.test(id)
      ? await getAdminCategory(id)
      : ({ status: "not_found" } as const);

    if (result.status === "not_found") {
      notFound();
    }

    if (result.status !== "ok") {
      return (
        <StatePanel
          tone="error"
          title={dict.admin.unavailableTitle}
          text={dict.admin.unavailableText}
        />
      );
    }

    category = result.category;
  }

  return (
    <div className="max-w-2xl space-y-6">
      <Link
        href={adminCategoriesPath(locale)}
        className="text-muted hover:text-foreground inline-flex items-center gap-1.5 text-sm transition-colors"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {dict.admin.categories.back}
      </Link>
      <CategoryForm
        locale={locale}
        target={category ? { id: category.id, version: category.updated_at } : null}
        values={toCategoryFormValues(category)}
        isActive={category?.is_active ?? true}
        copy={dict.admin.categories}
      />
    </div>
  );
}
