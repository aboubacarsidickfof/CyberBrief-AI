"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth/dal";
import { adminSourcesPath } from "@/lib/content/paths";
import { defaultLocale, isLocale } from "@/lib/i18n/config";
import { parseSourceForm, type SourceFieldErrors } from "@/lib/validation/admin-sources";
import { createSourceRepository } from "@/server/admin/source-repository";
import { saveSource, type SaveSourceResult } from "@/server/admin/sources";

export type SourceActionState =
  | { status: "idle" }
  | { status: "success" }
  | {
      status: "error";
      code: Exclude<SaveSourceResult["status"], "ok"> | "forbidden" | "invalid";
      fieldErrors?: SourceFieldErrors;
    };

/** Le rôle est revérifié à chaque appel, avant toute lecture en `service_role`. */
export async function saveSourceAction(
  _previousState: SourceActionState,
  formData: FormData,
): Promise<SourceActionState> {
  const user = await getCurrentUser();

  if (user?.role !== "admin") {
    return { status: "error", code: "forbidden" };
  }

  const parsed = parseSourceForm(formData);

  if (!parsed.ok) {
    return { status: "error", code: "invalid", fieldErrors: parsed.fieldErrors };
  }

  let result: SaveSourceResult;

  try {
    const repository = await createSourceRepository();
    result = repository
      ? await saveSource(parsed.request, { repository, actorId: user.id })
      : { status: "unavailable" };
  } catch {
    result = { status: "unavailable" };
  }

  if (result.status === "slug_taken") {
    return { status: "error", code: "slug_taken", fieldErrors: { slug: "taken" } };
  }

  if (result.status !== "ok") {
    return { status: "error", code: result.status };
  }

  revalidatePath("/[locale]", "layout");

  if (parsed.request.mode === "create") {
    const locale = String(formData.get("locale"));
    redirect(adminSourcesPath(isLocale(locale) ? locale : defaultLocale));
  }

  return { status: "success" };
}
