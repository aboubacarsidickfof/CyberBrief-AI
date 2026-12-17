"use client";

import Link from "next/link";
import { useActionState } from "react";

import { FieldError } from "@/components/auth/form-field";
import { FormAlert } from "@/components/auth/form-alert";
import { linkClassName } from "@/components/auth/form-styles";
import { PasswordInput } from "@/components/auth/password-input";
import { SubmitButton } from "@/components/auth/submit-button";
import { resetPasswordAction } from "@/lib/auth/actions";
import { authPath } from "@/lib/auth/paths";
import type { Locale } from "@/lib/i18n/config";
import type { AuthMessages } from "@/lib/i18n/types";
import type { AuthFormState } from "@/lib/validation/auth";

const initialState: AuthFormState = { status: "idle" };

type ResetPasswordFormProps = {
  locale: Locale;
  email: string | null;
  messages: AuthMessages;
  unavailable: boolean;
};

export function ResetPasswordForm({
  locale,
  email,
  messages,
  unavailable,
}: ResetPasswordFormProps) {
  const [state, formAction] = useActionState(resetPasswordAction, initialState);

  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;
  const hasFieldError = Boolean(
    fieldErrors && Object.entries(fieldErrors).some(([field]) => field !== "form"),
  );
  const topErrorCode =
    state.status === "error"
      ? (fieldErrors?.form ?? (hasFieldError ? null : state.code))
      : null;
  const passwordError = fieldErrors?.password
    ? messages.feedback[fieldErrors.password]
    : null;
  const confirmPasswordError = fieldErrors?.confirmPassword
    ? messages.feedback[fieldErrors.confirmPassword]
    : null;

  return (
    <form action={formAction} noValidate className="space-y-5">
      <input type="hidden" name="locale" value={locale} />

      {unavailable ? (
        <FormAlert tone="error">
          <span className="font-medium">{messages.common.unavailableTitle}</span>
          <span className="mt-1 block">{messages.common.unavailableText}</span>
        </FormAlert>
      ) : null}
      {topErrorCode ? <FormAlert tone="error">{messages.feedback[topErrorCode]}</FormAlert> : null}

      {email ? (
        <div className="border-line/70 bg-background/40 rounded-xl border px-3.5 py-2.5">
          <p className="text-muted font-mono text-[10px] tracking-[0.14em] uppercase">
            {messages.resetPassword.accountLabel}
          </p>
          <p className="text-foreground mt-1 truncate text-sm">{email}</p>
        </div>
      ) : null}

      <fieldset disabled={unavailable} className="min-w-0 space-y-4 border-0 p-0">
        <div className="space-y-1.5">
          <label
            htmlFor="reset-password"
            className="text-foreground/90 block text-sm font-medium"
          >
            {messages.fields.password}
          </label>
          <PasswordInput
            id="reset-password"
            name="password"
            autoComplete="new-password"
            invalid={Boolean(passwordError)}
            describedBy={
              passwordError
                ? "reset-password-hint reset-password-error"
                : "reset-password-hint"
            }
            disabled={unavailable}
            showLabel={messages.common.showPassword}
            hideLabel={messages.common.hidePassword}
          />
          <p id="reset-password-hint" className="text-muted text-xs leading-relaxed">
            {messages.fields.passwordHint}
          </p>
          <FieldError id="reset-password-error" message={passwordError} />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="reset-confirm-password"
            className="text-foreground/90 block text-sm font-medium"
          >
            {messages.fields.confirmPassword}
          </label>
          <PasswordInput
            id="reset-confirm-password"
            name="confirmPassword"
            autoComplete="new-password"
            invalid={Boolean(confirmPasswordError)}
            describedBy={
              confirmPasswordError ? "reset-confirm-password-error" : undefined
            }
            disabled={unavailable}
            showLabel={messages.common.showPassword}
            hideLabel={messages.common.hidePassword}
          />
          <FieldError
            id="reset-confirm-password-error"
            message={confirmPasswordError}
          />
        </div>

        <div className="pt-1">
          <SubmitButton
            label={messages.resetPassword.submit}
            pendingLabel={messages.resetPassword.submitting}
            disabled={unavailable}
          />
        </div>
      </fieldset>

      <div className="flex flex-col gap-2 border-t border-line/60 pt-5 text-center text-sm sm:flex-row sm:justify-between sm:text-left">
        <Link href={authPath(locale, "login")} className={linkClassName}>
          {messages.resetPassword.backToLogin}
        </Link>
        <Link href={authPath(locale, "forgotPassword")} className={linkClassName}>
          {messages.resetPassword.requestNewLink}
        </Link>
      </div>
    </form>
  );
}
