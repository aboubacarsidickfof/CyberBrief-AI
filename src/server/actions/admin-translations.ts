"use server";

import { revalidatePath } from "next/cache";

import { TRANSLATION_PROMPT_VERSION } from "@/lib/ai/translation";
import { getCurrentUser } from "@/lib/auth/dal";
import {
  parsePrepareForm,
  parseTranslationForm,
  type TranslationFieldErrors,
  type TranslationIntent,
} from "@/lib/validation/admin-translations";
import { manageTranslation, type ManageTranslationResult } from "@/server/admin/translation";
import { createTranslationRepository } from "@/server/admin/translation-repository";
import { getAiRuntime } from "@/server/ai/runtime";
import { translateArticle, type TranslateArticleResult } from "@/server/ai/translate";

/** Sous la durée maximale de la page, pour toujours enregistrer le coût de l'appel. */
const MAX_CALL_MS = 50_000;

export type PrepareActionState =
  | { status: "idle" }
  | { status: "success" }
  | {
      status: "error";
      code: Exclude<TranslateArticleResult["status"], "ok"> | "forbidden" | "configuration";
    };

/** Un appel IA par clic. Le rôle est revérifié avant toute dépense. */
export async function prepareTranslationAction(
  _previousState: PrepareActionState,
  formData: FormData,
): Promise<PrepareActionState> {
  const user = await getCurrentUser();

  if (user?.role !== "admin") {
    return { status: "error", code: "forbidden" };
  }

  const request = parsePrepareForm(formData);

  if (!request) {
    return { status: "error", code: "conflict" };
  }

  const runtime = getAiRuntime(TRANSLATION_PROMPT_VERSION);

  if (!runtime) {
    return { status: "error", code: "configuration" };
  }

  const { client, config } = runtime;
  let result: TranslateArticleResult;

  try {
    const repository = await createTranslationRepository();
    result = repository
      ? await translateArticle(request, {
          client,
          repository,
          config: { ...config, timeoutMs: Math.min(config.timeoutMs, MAX_CALL_MS) },
          actorId: user.id,
        })
      : { status: "unavailable" };
  } catch {
    result = { status: "unavailable" };
  }

  if (result.status !== "ok") {
    return { status: "error", code: result.status };
  }

  revalidatePath("/[locale]", "layout");
  return { status: "success" };
}

export type TranslationActionState =
  | { status: "idle" }
  | { status: "success"; intent: TranslationIntent }
  | {
      status: "error";
      code: Exclude<ManageTranslationResult["status"], "ok"> | "forbidden" | "invalid";
      fieldErrors?: TranslationFieldErrors;
    };

export async function manageTranslationAction(
  _previousState: TranslationActionState,
  formData: FormData,
): Promise<TranslationActionState> {
  const user = await getCurrentUser();

  if (user?.role !== "admin") {
    return { status: "error", code: "forbidden" };
  }

  const parsed = parseTranslationForm(formData);

  if (!parsed.ok) {
    return { status: "error", code: "invalid", fieldErrors: parsed.fieldErrors };
  }

  let result: ManageTranslationResult;

  try {
    const repository = await createTranslationRepository();
    result = repository
      ? await manageTranslation(parsed.request, { repository, actorId: user.id })
      : { status: "unavailable" };
  } catch {
    result = { status: "unavailable" };
  }

  if (result.status !== "ok") {
    return { status: "error", code: result.status };
  }

  revalidatePath("/[locale]", "layout");
  return { status: "success", intent: parsed.request.intent };
}
