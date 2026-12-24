"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/dal";
import { parseReviewForm, type ReviewFieldErrors, type ReviewIntent } from "@/lib/validation/admin";
import { createReviewRepository } from "@/server/admin/repository";
import { reviewArticle, type ReviewResult } from "@/server/admin/review";

export type ReviewActionState =
  | { status: "idle" }
  | { status: "success"; intent: ReviewIntent }
  | {
      status: "error";
      code: Exclude<ReviewResult["status"], "ok"> | "forbidden" | "invalid";
      fieldErrors?: ReviewFieldErrors;
    };

/**
 * Point d'entrée public : le rôle est revérifié à chaque appel, sans se fier à
 * la page qui a affiché le formulaire.
 */
export async function reviewArticleAction(
  _previousState: ReviewActionState,
  formData: FormData,
): Promise<ReviewActionState> {
  const user = await getCurrentUser();

  if (user?.role !== "admin") {
    return { status: "error", code: "forbidden" };
  }

  const parsed = parseReviewForm(formData);

  if (!parsed.ok) {
    return { status: "error", code: "invalid", fieldErrors: parsed.fieldErrors };
  }

  const repository = await createReviewRepository();

  if (!repository) {
    return { status: "error", code: "unavailable" };
  }

  let result: ReviewResult;

  try {
    result = await reviewArticle(parsed.request, { repository, actorId: user.id });
  } catch {
    return { status: "error", code: "unavailable" };
  }

  if (["ok", "categories_failed", "alerts_failed"].includes(result.status)) {
    revalidatePath("/[locale]", "layout");
  }

  return result.status === "ok"
    ? { status: "success", intent: parsed.request.intent }
    : { status: "error", code: result.status };
}
