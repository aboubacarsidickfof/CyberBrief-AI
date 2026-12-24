"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth/dal";
import { adminCategoriesPath } from "@/lib/content/paths";
import { defaultLocale, isLocale } from "@/lib/i18n/config";
import { parseCategoryForm, type CategoryFieldErrors } from "@/lib/validation/admin-categories";
import { saveCategory, type SaveCategoryResult } from "@/server/admin/categories";
import { createCategoryRepository } from "@/server/admin/category-repository";

export type CategoryActionState =
  | { status: "idle" }
  | { status: "success" }
  | {
      status: "error";
      code: Exclude<SaveCategoryResult["status"], "ok"> | "forbidden" | "invalid";
      fieldErrors?: CategoryFieldErrors;
      /** Catégorie créée sans ses textes : la suite se fait sur sa fiche. */
      categoryId?: string;
    };

/** Le rôle est revérifié à chaque appel. */
export async function saveCategoryAction(
  _previousState: CategoryActionState,
  formData: FormData,
): Promise<CategoryActionState> {
  const user = await getCurrentUser();

  if (user?.role !== "admin") {
    return { status: "error", code: "forbidden" };
  }

  const parsed = parseCategoryForm(formData);

  if (!parsed.ok) {
    return { status: "error", code: "invalid", fieldErrors: parsed.fieldErrors };
  }

  let result: SaveCategoryResult;

  try {
    const repository = await createCategoryRepository();
    result = repository
      ? await saveCategory(parsed.request, { repository, actorId: user.id })
      : { status: "unavailable" };
  } catch {
    result = { status: "unavailable" };
  }

  if (result.status === "slug_taken") {
    return { status: "error", code: "slug_taken", fieldErrors: { slug: "taken" } };
  }

  const isCreation = parsed.request.mode === "create";

  if (result.status === "ok" || result.status === "texts_failed") {
    revalidatePath("/[locale]", "layout");
  }

  if (result.status !== "ok") {
    return {
      status: "error",
      code: result.status,
      ...(isCreation && result.categoryId ? { categoryId: result.categoryId } : {}),
    };
  }

  if (isCreation) {
    const locale = String(formData.get("locale"));
    redirect(adminCategoriesPath(isLocale(locale) ? locale : defaultLocale));
  }

  return { status: "success" };
}
