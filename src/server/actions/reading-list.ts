"use server";

import { refresh } from "next/cache";

import { getCurrentUser } from "@/lib/auth/dal";
import { parseBookmarkForm, parseHistoryForm } from "@/lib/validation/reading-list";
import {
  changeHistory,
  recordReading,
  setBookmark,
  type ReadingListRepository,
  type ReadingListResult,
} from "@/server/account/reading-list";
import { createReadingListRepository } from "@/server/account/reading-list-repository";

export type ReadingListActionState = "idle" | "signed_out" | ReadingListResult;

/** L'identité est relue dans la session à chaque appel. */
async function asReader(
  run: (repository: ReadingListRepository, userId: string) => Promise<ReadingListResult>,
): Promise<ReadingListActionState> {
  const user = await getCurrentUser();

  if (!user) {
    return "signed_out";
  }

  try {
    const repository = await createReadingListRepository();
    return repository ? await run(repository, user.id) : "unavailable";
  } catch {
    return "unavailable";
  }
}

export async function setBookmarkAction(
  _previousState: ReadingListActionState,
  formData: FormData,
): Promise<ReadingListActionState> {
  const request = parseBookmarkForm(formData);

  if (!request) {
    return "not_found";
  }

  const result = await asReader((repository, userId) => setBookmark(request, repository, userId));

  if (result === "ok") {
    refresh();
  }

  return result;
}

export async function changeHistoryAction(
  _previousState: ReadingListActionState,
  formData: FormData,
): Promise<ReadingListActionState> {
  const request = parseHistoryForm(formData);

  if (!request) {
    return "not_found";
  }

  const result = await asReader((repository, userId) => changeHistory(request, repository, userId));

  if (result === "ok") {
    refresh();
  }

  return result;
}

/** Appelée par la fiche après quelques secondes de lecture ; rien à réafficher. */
export async function recordReadingAction(articleId: string): Promise<void> {
  await asReader((repository, userId) => recordReading(articleId, repository, userId, new Date()));
}
