"use client";

import Link from "next/link";
import { useActionState } from "react";

import { FieldError } from "@/components/auth/form-field";
import { FormAlert } from "@/components/auth/form-alert";
import { inputClassName, linkClassName } from "@/components/auth/form-styles";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonVariants } from "@/components/ui/button";
import { forgotPasswordAction } from "@/lib/auth/actions";
import { authPath } from "@/lib/auth/paths";
import type { Locale } from "@/lib/i18n/config";
import type { AuthMessages } from "@/lib/i18n/types";
import type { AuthFormState } from "@/lib/validation/auth";

const initialState: AuthFormState = { status: "idle" };

type ForgotPasswordFormProps = {
  locale: Locale;
  messages: AuthMessages;
  unavailable: boolean;
};

export function ForgotPasswordForm({
  locale,
  messages,
  unavailable,
}: ForgotPasswordFormProps) {
  const [state, formAction] = useActionState(forgotPasswordAction, initialState);

  if (state.status === "success") {
    return (
      <div className="space-y-5">
        <FormAlert tone="success">{messages.feedback[state.code]}</FormAlert>
        <Link
          href={authPath(locale, "login")}
          className={buttonVariants({ size: "lg", className: "w-full" })}
        >
          {messages.forgotPassword.loginLink}
        </Link>
      </div>
    );
  }

  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;
  const hasFieldError = Boolean(
    fieldErrors && Object.entries(fieldErrors).some(([field]) => field !== "form"),
  );
  const topErrorCode =
    state.status === "error"
      ? (fieldErrors?.form ?? (hasFieldError ? null : state.code))
      : null;
  const emailError = fieldErrors?.email ? messages.feedback[fieldErrors.email] : null;
  const emailValue = state.status === "error" ? (state.values?.email ?? "") : "";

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

      <fieldset disabled={unavailable} className="min-w-0 space-y-4 border-0 p-0">
        <div className="space-y-1.5">
          <label htmlFor="forgot-email" className="text-foreground/90 block text-sm font-medium">
            {messages.fields.email}
          </label>
          <input
            id="forgot-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={254}
            disabled={unavailable}
            defaultValue={emailValue}
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? "forgot-email-error" : undefined}
            className={inputClassName}
          />
          <FieldError id="forgot-email-error" message={emailError} />
        </div>

        <div className="pt-1">
          <SubmitButton
            label={messages.forgotPassword.submit}
            pendingLabel={messages.forgotPassword.submitting}
            disabled={unavailable}
          />
        </div>
      </fieldset>

      <p className="text-muted border-t border-line/60 pt-5 text-center text-sm">
        {messages.forgotPassword.remembered}{" "}
        <Link href={authPath(locale, "login")} className={linkClassName}>
          {messages.forgotPassword.loginLink}
        </Link>
      </p>
    </form>
  );
}
