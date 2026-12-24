import "server-only";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SourceForm } from "@/components/admin/source-form";
import { StatePanel } from "@/components/content/state-panel";
import { requireAdmin } from "@/lib/auth/dal";
import { adminSourcePath, adminSourcesPath } from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { UUID_PATTERN } from "@/lib/validation/admin";
import { toSourceFormValues } from "@/lib/validation/admin-sources";
import { getAdminSource } from "@/server/queries/admin-sources";
import type { SourceRow } from "@/types/database";

type SourceEditorProps = {
  locale: Locale;
  dict: Dictionary;
  /** Absent : nouvelle source. */
  params?: Promise<{ id: string }>;
};

export async function SourceEditor({ locale, dict, params }: SourceEditorProps) {
  const id = (await params)?.id;
  // Avant toute lecture en `service_role`.
  await requireAdmin(locale, adminSourcePath(locale, id ?? "new"));

  let source: SourceRow | null = null;

  if (id !== undefined) {
    const result = UUID_PATTERN.test(id)
      ? await getAdminSource(id)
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

    source = result.source;
  }

  return (
    <div className="max-w-2xl space-y-6">
      <Link
        href={adminSourcesPath(locale)}
        className="text-muted hover:text-foreground inline-flex items-center gap-1.5 text-sm transition-colors"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {dict.admin.sources.back}
      </Link>
      <SourceForm
        locale={locale}
        target={source ? { id: source.id, version: source.updated_at } : null}
        values={toSourceFormValues(source)}
        isActive={source?.is_active ?? true}
        copy={dict.admin.sources}
      />
    </div>
  );
}
