import { z } from "zod";

import { locales } from "@/lib/i18n/config";

import { DISPLAY_NAME_MAX_LENGTH } from "./constants";

/**
 * Schémas de validation et types partagés de l'authentification.
 *
 * Les messages Zod sont des codes de traduction (voir `feedback` dans
 * `messages/fr.json` et `messages/en.json`), jamais des phrases destinées à
 * l'utilisateur : la traduction est faite au plus près de l'interface.
 */

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_BYTES = 72;
export const DISPLAY_NAME_MIN_LENGTH = 2;
export const EMAIL_MAX_LENGTH = 254;

export const AUTH_FEEDBACK_CODES = [
  "generic",
  "unavailable",
  "required",
  "invalid_email",
  "display_name_invalid",
  "password_too_short",
  "password_too_long",
  "password_too_weak",
  "password_reuse",
  "password_mismatch",
  "invalid_credentials",
  "email_not_confirmed",
  "rate_limited",
  "signup_check_email",
  "reset_email_sent",
  "password_updated",
  "email_confirmed",
  "invalid_or_expired_link",
  "signed_out",
  "account_deleted",
] as const;

export type AuthErrorCode = (typeof AUTH_FEEDBACK_CODES)[number];

export const AUTH_FIELDS = ["displayName", "email", "password", "confirmPassword", "form"] as const;

export type AuthField = (typeof AUTH_FIELDS)[number];

export type AuthFieldErrors = Partial<Record<AuthField, AuthErrorCode>>;

export type AuthFormValues = {
  displayName?: string;
  email?: string;
};

export type AuthFormState =
  | { status: "idle" }
  | {
      status: "error";
      code: AuthErrorCode;
      fieldErrors?: AuthFieldErrors;
      values?: AuthFormValues;
    }
  | { status: "success"; code: AuthErrorCode };

export function isAuthField(value: unknown): value is AuthField {
  return typeof value === "string" && (AUTH_FIELDS as readonly string[]).includes(value);
}

export function isAuthErrorCode(value: unknown): value is AuthErrorCode {
  return typeof value === "string" && (AUTH_FEEDBACK_CODES as readonly string[]).includes(value);
}

export const localeSchema = z.enum(locales);

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "required")
  .max(EMAIL_MAX_LENGTH, "invalid_email")
  .pipe(z.email("invalid_email"));

export const displayNameSchema = z
  .string()
  .trim()
  .max(DISPLAY_NAME_MAX_LENGTH, "display_name_invalid")
  .refine(
    (value) => value.length === 0 || value.length >= DISPLAY_NAME_MIN_LENGTH,
    "display_name_invalid",
  );

const newPasswordSchema = z
  .string()
  .min(1, "required")
  .min(PASSWORD_MIN_LENGTH, "password_too_short")
  .superRefine((value, ctx) => {
    const bytes = new TextEncoder().encode(value).length;

    if (bytes > PASSWORD_MAX_BYTES) {
      ctx.addIssue({ code: "custom", message: "password_too_long" });
      return;
    }

    if (!/[a-z]/.test(value) || !/[A-Z]/.test(value) || !/[0-9]/.test(value)) {
      ctx.addIssue({ code: "custom", message: "password_too_weak" });
    }
  });

const confirmPasswordSchema = z.string().min(1, "required");

const nextSchema = z.string().max(512).optional();

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "required").max(256, "invalid_credentials"),
  locale: localeSchema,
  next: nextSchema,
});

export const signUpSchema = z
  .object({
    displayName: displayNameSchema,
    email: emailSchema,
    password: newPasswordSchema,
    confirmPassword: confirmPasswordSchema,
    locale: localeSchema,
    next: nextSchema,
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "password_mismatch",
  });

export const forgotPasswordSchema = z.object({
  email: emailSchema,
  locale: localeSchema,
});

export const resetPasswordSchema = z
  .object({
    password: newPasswordSchema,
    confirmPassword: confirmPasswordSchema,
    locale: localeSchema,
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "password_mismatch",
  });

export type LoginInput = z.infer<typeof loginSchema>;
export type SignUpInput = z.infer<typeof signUpSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
