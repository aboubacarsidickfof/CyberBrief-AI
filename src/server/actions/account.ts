"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth/dal";
import { authPath } from "@/lib/auth/paths";
import { defaultLocale, isLocale } from "@/lib/i18n/config";
import { rememberLocale } from "@/lib/i18n/remember";
import { getAccounts, getVisitorHeaders, setSessionCookies } from "@/server/auth";
import {
  parseCategoriesForm,
  parseDeletionForm,
  parseFollowForm,
  parseProfileForm,
} from "@/lib/validation/account";
import {
  deleteAccount,
  followCategory,
  saveFollowedCategories,
  type DeletionResult,
} from "@/server/account/settings";
import {
  createAccountRepository,
  createDeletionRepository,
} from "@/server/account/settings-repository";

export type AccountActionState =
  | "idle"
  | "ok"
  | "signed_out"
  | "not_found"
  | "invalid"
  | "display_name_invalid"
  | Exclude<DeletionResult, "ok">;

type Repository = NonNullable<Awaited<ReturnType<typeof createAccountRepository>>>;

/** L'identité est relue dans la session à chaque appel. */
async function asReader(
  run: (repository: Repository, userId: string) => Promise<AccountActionState>,
): Promise<AccountActionState> {
  const user = await getCurrentUser();

  if (!user) {
    return "signed_out";
  }

  let result: AccountActionState;

  try {
    const repository = await createAccountRepository();
    result = repository ? await run(repository, user.id) : "unavailable";
  } catch {
    result = "unavailable";
  }

  if (result === "ok") {
    refresh();
  }

  return result;
}

export async function saveProfileAction(
  _previousState: AccountActionState,
  formData: FormData,
): Promise<AccountActionState> {
  const parsed = parseProfileForm(formData);

  if (!parsed.ok) {
    return parsed.code;
  }

  return asReader(async (repository, userId) => {
    if (!(await repository.updateProfile(userId, parsed.profile))) {
      return "unavailable";
    }

    await rememberLocale(parsed.profile.locale);
    return "ok";
  });
}

export async function saveCategoriesAction(
  _previousState: AccountActionState,
  formData: FormData,
): Promise<AccountActionState> {
  const requested = parseCategoriesForm(formData);

  return requested
    ? asReader((repository, userId) => saveFollowedCategories(requested, repository, userId))
    : "invalid";
}

export async function followCategoryAction(
  _previousState: AccountActionState,
  formData: FormData,
): Promise<AccountActionState> {
  const request = parseFollowForm(formData);

  return request
    ? asReader((repository, userId) => followCategory(request, repository, userId))
    : "invalid";
}

export async function deleteAccountAction(
  _previousState: AccountActionState,
  formData: FormData,
): Promise<AccountActionState> {
  const user = await getCurrentUser();

  if (!user) {
    return "signed_out";
  }

  const password = parseDeletionForm(formData);

  if (!password) {
    return "invalid_password";
  }

  let result: DeletionResult = "unavailable";

  try {
    const repository = createDeletionRepository();

    if (repository && user.email) {
      result = await deleteAccount({ id: user.id, email: user.email }, password, repository);
    }
  } catch {
    result = "unavailable";
  }

  if (result !== "ok") {
    return result;
  }

  try {
    // Le compte n'existe plus : il reste à retirer les cookies de session.
    await setSessionCookies((await getAccounts()?.signOut(await getVisitorHeaders())) ?? []);
  } catch {
    // Sans effet sur la suppression, déjà faite.
  }

  const locale = String(formData.get("locale"));
  redirect(`${authPath(isLocale(locale) ? locale : defaultLocale, "login")}?etat=compte-supprime`);
}
