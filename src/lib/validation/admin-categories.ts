import { z } from "zod";

import { cleanText } from "@/lib/ai/sanitize";
import { AUTOMATION_SOURCE_SLUG_PATTERN } from "@/lib/automation/schemas";
import type { CategoryRow } from "@/types/database";

/** Validation du formulaire des catégories (codes d'erreur traduits par l'interface). */

export type CategoryContent = Pick<CategoryRow, "sort_order" | "is_active">;
export type CategoryText = { name: string; description: string | null };
export type CategoryTexts = Record<"fr" | "en", CategoryText>;

export type CategoryFieldError = "required" | "too_long" | "invalid" | "taken";
export type CategoryField =
  "slug" | "name_fr" | "description_fr" | "name_en" | "description_en" | "sort_order";
export type CategoryFieldErrors = Partial<Record<CategoryField | "form", CategoryFieldError>>;

type Content = { content: CategoryContent; texts: CategoryTexts };
export type CategoryRequest =
  | ({ mode: "create"; slug: string } & Content)
  /** `version` : `updated_at` lu à l'ouverture, détecte une modification concurrente. */
  | ({ mode: "update"; categoryId: string; version: string } & Content);

export type ParsedCategoryForm =
  { ok: true; request: CategoryRequest } | { ok: false; fieldErrors: CategoryFieldErrors };

const line = (maxLength: number) =>
  z
    .string("invalid")
    .transform((value) => cleanText(value, Infinity).replace(/\s+/g, " ").trim())
    .pipe(z.string().max(maxLength, "too_long"));
const requiredLine = (maxLength: number) => line(maxLength).pipe(z.string().min(1, "required"));
const description = line(600).transform((value) => value || null);

// Ordre du formulaire ; `sort_order` est un `smallint`.
const updateShape = {
  name_fr: requiredLine(120),
  description_fr: description,
  name_en: requiredLine(120),
  description_en: description,
  sort_order: z
    .string("invalid")
    .trim()
    .regex(/^\d{1,5}$/, "invalid")
    .transform(Number)
    .pipe(z.number().max(32_767, "invalid")),
};
const updateSchema = z.object(updateShape);
const createSchema = z.object({
  slug: requiredLine(80).pipe(z.string().regex(AUTOMATION_SOURCE_SLUG_PATTERN, "invalid")),
  ...updateShape,
});
const targetSchema = z.object({
  categoryId: z.guid(),
  version: z.iso.datetime({ offset: true }),
});

function toFieldErrors(error: z.ZodError): CategoryFieldErrors {
  const errors: CategoryFieldErrors = {};

  for (const { path, message } of error.issues) {
    errors[path[0] as CategoryField] ??=
      message === "required" || message === "too_long" ? message : "invalid";
  }

  return errors;
}

export function parseCategoryForm(formData: FormData): ParsedCategoryForm {
  const values = Object.fromEntries(formData);
  const isUpdate = formData.has("categoryId");
  const target = targetSchema.safeParse(values);

  if (isUpdate && !target.success) {
    return { ok: false, fieldErrors: { form: "invalid" } };
  }

  // L'identifiant figure dans les adresses publiques : il n'est lu qu'à la création.
  const parsed = isUpdate ? updateSchema.safeParse(values) : createSchema.safeParse(values);

  if (!parsed.success) {
    return { ok: false, fieldErrors: toFieldErrors(parsed.error) };
  }

  const { data } = parsed;
  const shared: Content = {
    content: { sort_order: data.sort_order, is_active: formData.get("isActive") === "on" },
    texts: {
      fr: { name: data.name_fr, description: data.description_fr },
      en: { name: data.name_en, description: data.description_en },
    },
  };

  return {
    ok: true,
    request: target.success
      ? { mode: "update", ...target.data, ...shared }
      : { mode: "create", slug: "slug" in data ? String(data.slug) : "", ...shared },
  };
}

/** Valeurs initiales du formulaire (`null` : nouvelle catégorie). */
export function toCategoryFormValues(
  category: (CategoryContent & { slug: string; texts: Partial<CategoryTexts> }) | null,
): Record<CategoryField, string> {
  const { fr, en } = category?.texts ?? {};

  return {
    slug: category?.slug ?? "",
    name_fr: fr?.name ?? "",
    description_fr: fr?.description ?? "",
    name_en: en?.name ?? "",
    description_en: en?.description ?? "",
    sort_order: String(category?.sort_order ?? 0),
  };
}
