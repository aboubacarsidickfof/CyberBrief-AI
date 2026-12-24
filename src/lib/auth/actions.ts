"use server";

import { redirect } from "next/navigation";
import type { z } from "zod";

import { authCallbackPath, authPath, sanitizeNextPath } from "@/lib/auth/paths";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { rememberLocale } from "@/lib/i18n/remember";
import {
  forgotPasswordSchema,
  isAuthErrorCode,
  isAuthField,
  localeSchema,
  loginSchema,
  resetPasswordSchema,
  signUpSchema,
  type AuthErrorCode,
  type AuthFieldErrors,
  type AuthFormState,
  type AuthFormValues,
} from "@/lib/validation/auth";
import { canEmailAccounts, getAccounts, getVisitorHeaders, setSessionCookies } from "@/server/auth";
import { getDatabase } from "@/server/db";
import { limitLogin, limitPasswordReset, limitSignUp } from "@/server/security/limits";

/**
 * Server Actions d'authentification.
 *
 * Chaque action est un point d'entrée public : elle revalide toutes les
 * entrées, applique la politique de mot de passe et ne fait jamais confiance
 * aux champs cachés (locale, redirection) sans les valider à nouveau.
 * Les messages renvoyés sont des codes traduits côté interface ; aucune
 * information ne permet de savoir si un compte existe (anti-énumération).
 */

function readString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function echoValues(email: string, displayName?: string): AuthFormValues {
  return {
    email: email.trim().slice(0, 254),
    ...(displayName !== undefined ? { displayName: displayName.trim().slice(0, 80) } : {}),
  };
}

function validationError(error: z.ZodError, values?: AuthFormValues): AuthFormState {
  const fieldErrors: AuthFieldErrors = {};
  let code: AuthErrorCode = "generic";

  for (const issue of error.issues) {
    const message = isAuthErrorCode(issue.message) ? issue.message : "generic";
    const field = issue.path[0];

    if (isAuthField(field) && !fieldErrors[field]) {
      fieldErrors[field] = message;
    }

    if (code === "generic") {
      code = message;
    }
  }

  return { status: "error", code, fieldErrors, values };
}

function rateLimitedState(values: AuthFormValues): AuthFormState {
  return {
    status: "error",
    code: "rate_limited",
    fieldErrors: { form: "rate_limited" },
    values,
  };
}

/** Chemin du lien de confirmation, avec la page à ouvrir ensuite. */
function confirmationPath(locale: Locale, nextPath: string | undefined): string {
  const next = sanitizeNextPath(nextPath, locale) ?? authPath(locale, "dashboard");
  return `${authCallbackPath(locale)}?${new URLSearchParams({ next })}`;
}

function logFailure(operation: string, error: unknown): void {
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  console.error(`[auth] ${operation} failed`, { code });
}

/** Langue du compte sur cet appareil ; son absence n'empêche pas la connexion. */
async function rememberAccountLocale(userId: string): Promise<void> {
  try {
    const profile = await getDatabase()?.asUser(userId, (tx) =>
      tx.selectFrom("profiles").select("locale").where("id", "=", userId).executeTakeFirst(),
    );

    if (profile?.locale && isLocale(profile.locale)) {
      await rememberLocale(profile.locale);
    }
  } catch (error) {
    logFailure("locale read", error);
  }
}

export async function signUpAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const rawEmail = readString(formData, "email");
  const rawDisplayName = readString(formData, "displayName");
  const rawValues = echoValues(rawEmail, rawDisplayName);

  const parsed = signUpSchema.safeParse({
    displayName: rawDisplayName,
    email: rawEmail,
    password: readString(formData, "password"),
    confirmPassword: readString(formData, "confirmPassword"),
    locale: readString(formData, "locale"),
    next: readString(formData, "next") || undefined,
  });

  if (!parsed.success) {
    return validationError(parsed.error, rawValues);
  }

  const { displayName, email, password, locale, next } = parsed.data;
  const accounts = getAccounts();

  if (!accounts || !canEmailAccounts()) {
    return { status: "error", code: "unavailable", values: rawValues };
  }

  try {
    // Une adresse déjà inscrite compte et reçoit la même réponse.
    const attempt = await limitSignUp(
      () =>
        accounts.signUp({
          email,
          password,
          displayName: displayName || undefined,
          locale,
          returnPath: confirmationPath(locale, next),
        }),
      () => true,
    );

    return attempt.limited
      ? rateLimitedState(rawValues)
      : { status: "success", code: "signup_check_email" };
  } catch (error) {
    logFailure("sign-up", error);
    return { status: "error", code: "generic", values: rawValues };
  }
}

export async function loginAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const rawEmail = readString(formData, "email");
  const rawValues = echoValues(rawEmail);

  const parsed = loginSchema.safeParse({
    email: rawEmail,
    password: readString(formData, "password"),
    locale: readString(formData, "locale"),
    next: readString(formData, "next") || undefined,
  });

  if (!parsed.success) {
    return validationError(parsed.error, rawValues);
  }

  const { email, password, locale, next } = parsed.data;
  const accounts = getAccounts();

  if (!accounts) {
    return { status: "error", code: "unavailable", values: rawValues };
  }

  try {
    const visitor = await getVisitorHeaders();
    const attempt = await limitLogin(
      email,
      () =>
        accounts.signIn({ email, password, returnPath: confirmationPath(locale, next) }, visitor),
      ({ status }) => status === "invalid",
    );

    if (attempt.limited) {
      return rateLimitedState(rawValues);
    }

    const { result } = attempt;

    if (result.status !== "ok") {
      // Compte inexistant, suspendu ou mauvais mot de passe : même message.
      const code = result.status === "unconfirmed" ? "email_not_confirmed" : "invalid_credentials";
      return { status: "error", code, values: rawValues };
    }

    await setSessionCookies(result.cookies);
    await rememberAccountLocale(result.userId);
  } catch (error) {
    logFailure("sign-in", error);
    return { status: "error", code: "generic", values: rawValues };
  }

  const target = sanitizeNextPath(next, locale) ?? authPath(locale, "dashboard");

  redirect(target);
}

export async function forgotPasswordAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const rawEmail = readString(formData, "email");
  const rawValues = echoValues(rawEmail);

  const parsed = forgotPasswordSchema.safeParse({
    email: rawEmail,
    locale: readString(formData, "locale"),
  });

  if (!parsed.success) {
    return validationError(parsed.error, rawValues);
  }

  const { email, locale } = parsed.data;
  const accounts = getAccounts();

  if (!accounts || !canEmailAccounts()) {
    return { status: "error", code: "unavailable", values: rawValues };
  }

  try {
    const decision = await limitPasswordReset(email);

    if (decision === "limited") {
      return rateLimitedState(rawValues);
    }

    if (decision === "send") {
      await accounts.requestReset({ email, returnPath: authPath(locale, "resetPassword") });
    }
  } catch (error) {
    // Même réponse, y compris en cas d'échec : elle ne révèle rien.
    logFailure("password reset request", error);
  }

  return { status: "success", code: "reset_email_sent" };
}

export async function resetPasswordAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = resetPasswordSchema.safeParse({
    password: readString(formData, "password"),
    confirmPassword: readString(formData, "confirmPassword"),
    locale: readString(formData, "locale"),
  });

  if (!parsed.success) {
    return validationError(parsed.error);
  }

  const { password, locale } = parsed.data;
  const accounts = getAccounts();

  if (!accounts) {
    return { status: "error", code: "unavailable" };
  }

  try {
    // Ferme aussi toutes les sessions du compte.
    const result = await accounts.resetPassword(readString(formData, "token"), password);

    if (result === "invalid_token") {
      return { status: "error", code: "invalid_or_expired_link" };
    }

    if (result === "same_password") {
      return {
        status: "error",
        code: "password_reuse",
        fieldErrors: { password: "password_reuse" },
      };
    }
  } catch (error) {
    logFailure("password reset", error);
    return { status: "error", code: "generic" };
  }

  redirect(`${authPath(locale, "login")}?etat=mot-de-passe-modifie`);
}

export async function signOutAction(formData: FormData): Promise<void> {
  const parsedLocale = localeSchema.safeParse(readString(formData, "locale"));
  const locale = parsedLocale.success ? parsedLocale.data : "fr";

  try {
    await setSessionCookies((await getAccounts()?.signOut(await getVisitorHeaders())) ?? []);
  } catch (error) {
    logFailure("sign-out", error);
  }

  redirect(`${authPath(locale, "login")}?etat=deconnexion`);
}
