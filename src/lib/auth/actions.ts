"use server";

import { redirect } from "next/navigation";
import type { z } from "zod";

import { authCallbackPath, authPath, sanitizeNextPath } from "@/lib/auth/paths";
import { isLocale } from "@/lib/i18n/config";
import { rememberLocale } from "@/lib/i18n/remember";
import { getSiteUrl } from "@/lib/site";
import { createSupabaseServerClient } from "@/lib/supabase/server";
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

type SupabaseAuthErrorLike = {
  code?: string;
  status?: number;
};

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

function isExistingAccount(error: SupabaseAuthErrorLike): boolean {
  return error.code === "user_already_exists" || error.code === "email_exists";
}

function isRateLimited(error: SupabaseAuthErrorLike): boolean {
  return (
    error.status === 429 ||
    error.code === "over_email_send_rate_limit" ||
    error.code === "over_request_rate_limit" ||
    error.code === "over_sms_send_rate_limit"
  );
}

function rateLimitedState(values: AuthFormValues): AuthFormState {
  return {
    status: "error",
    code: "rate_limited",
    fieldErrors: { form: "rate_limited" },
    values,
  };
}

function buildAuthCallbackUrl(locale: "fr" | "en", nextPath: string | undefined): string {
  const safeNext = sanitizeNextPath(nextPath, locale) ?? authPath(locale, "dashboard");
  const callbackUrl = new URL(authCallbackPath(locale), `${getSiteUrl()}/`);
  callbackUrl.searchParams.set("next", safeNext);
  return callbackUrl.toString();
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
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return { status: "error", code: "unavailable", values: rawValues };
  }

  try {
    const attempt = await limitSignUp(
      () =>
        supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              locale,
              ...(displayName ? { display_name: displayName } : {}),
            },
            emailRedirectTo: buildAuthCallbackUrl(locale, next),
          },
        }),
      // Une adresse déjà inscrite compte : la réponse affichée est la même.
      ({ error }) => !error || isExistingAccount(error),
    );

    if (attempt.limited) {
      return rateLimitedState(rawValues);
    }

    const { error } = attempt.result;

    if (error) {
      if (isRateLimited(error)) {
        return rateLimitedState(rawValues);
      }

      if (error.code === "email_address_invalid") {
        return {
          status: "error",
          code: "invalid_email",
          fieldErrors: { email: "invalid_email" },
          values: rawValues,
        };
      }

      if (error.code === "weak_password") {
        return {
          status: "error",
          code: "password_too_weak",
          fieldErrors: { password: "password_too_weak" },
          values: rawValues,
        };
      }

      if (isExistingAccount(error)) {
        // Réponse générique identique à une inscription réussie : ne révèle
        // pas si l'adresse possède déjà un compte.
        return { status: "success", code: "signup_check_email" };
      }

      return { status: "error", code: "generic", values: rawValues };
    }

    return { status: "success", code: "signup_check_email" };
  } catch {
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
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return { status: "error", code: "unavailable", values: rawValues };
  }

  let failure: AuthErrorCode | null = null;

  try {
    const attempt = await limitLogin(
      email,
      () => supabase.auth.signInWithPassword({ email, password }),
      ({ error }) => error?.code === "invalid_credentials",
    );

    if (attempt.limited) {
      return rateLimitedState(rawValues);
    }

    const { data, error } = attempt.result;

    if (error) {
      if (isRateLimited(error)) {
        failure = "rate_limited";
      } else if (error.code === "email_not_confirmed") {
        failure = "email_not_confirmed";
      } else {
        // Identifiants invalides, compte inexistant ou autre refus : message
        // générique unique pour empêcher l'énumération des comptes.
        failure = "invalid_credentials";
      }
    } else {
      // Langue du compte sur cet appareil ; son absence n'empêche pas la connexion.
      const { data: profile } = await supabase
        .from("profiles")
        .select("locale")
        .eq("id", data.user.id)
        .maybeSingle();

      if (profile?.locale && isLocale(profile.locale)) {
        await rememberLocale(profile.locale);
      }
    }
  } catch {
    failure = "generic";
  }

  if (failure) {
    return { status: "error", code: failure, values: rawValues };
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
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return { status: "error", code: "unavailable", values: rawValues };
  }

  try {
    const decision = await limitPasswordReset(email);

    if (decision === "limited") {
      return rateLimitedState(rawValues);
    }

    if (decision === "skip") {
      return { status: "success", code: "reset_email_sent" };
    }

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: buildAuthCallbackUrl(locale, authPath(locale, "resetPassword")),
    });

    if (error && isRateLimited(error)) {
      return rateLimitedState(rawValues);
    }
  } catch {
    // Réponse générique volontaire, y compris en cas d'échec transitoire.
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
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return { status: "error", code: "unavailable" };
  }

  try {
    const { data, error } = await supabase.auth.getClaims();

    if (error || !data?.claims?.sub) {
      return { status: "error", code: "invalid_or_expired_link" };
    }

    const { error: updateError } = await supabase.auth.updateUser({ password });

    if (updateError) {
      if (updateError.code === "same_password") {
        return {
          status: "error",
          code: "password_reuse",
          fieldErrors: { password: "password_reuse" },
        };
      }

      if (updateError.code === "weak_password") {
        return {
          status: "error",
          code: "password_too_weak",
          fieldErrors: { password: "password_too_weak" },
        };
      }

      if (isRateLimited(updateError)) {
        return {
          status: "error",
          code: "rate_limited",
          fieldErrors: { form: "rate_limited" },
        };
      }

      return { status: "error", code: "generic" };
    }
  } catch {
    return { status: "error", code: "generic" };
  }

  try {
    // Révoque toutes les sessions existantes après un changement de mot de passe.
    await supabase.auth.signOut({ scope: "global" });
  } catch {
    // Le mot de passe est déjà modifié ; l'utilisateur pourra se reconnecter.
  }

  redirect(`${authPath(locale, "login")}?etat=mot-de-passe-modifie`);
}

export async function signOutAction(formData: FormData): Promise<void> {
  const parsedLocale = localeSchema.safeParse(readString(formData, "locale"));
  const locale = parsedLocale.success ? parsedLocale.data : "fr";
  const supabase = await createSupabaseServerClient();

  if (supabase) {
    try {
      await supabase.auth.signOut();
    } catch {
      // La redirection reste effective même si la révocation réseau échoue.
    }
  }

  redirect(`${authPath(locale, "login")}?etat=deconnexion`);
}
