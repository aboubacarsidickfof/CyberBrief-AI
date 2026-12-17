"use client";

import Link from "next/link";
import { useActionState } from "react";

import { FieldError } from "@/components/auth/form-field";
import { FormAlert } from "@/components/auth/form-alert";
import { inputClassName, linkClassName } from "@/components/auth/form-styles";
import { PasswordInput } from "@/components/auth/password-input";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonVariants } from "@/components/ui/button";
import { signUpAction } from "@/lib/auth/actions";
import { authPath, withNextParam } from "@/lib/auth/paths";
import type { Locale } from "@/lib/i18n/config";
import type { AuthMessages } from "@/lib/i18n/types";
import type { AuthFormState } from "@/lib/validation/auth";

const initialState: AuthFormState = { status: "idle" };

type SignUpFormProps = {
  locale: Locale;
  next?: string;
  messages: AuthMessages;
  unavailable: boolean;
};

export function SignUpForm({ locale, next, messages, unavailable }: SignUpFormProps) {
  const [state, formAction] = useActionState(signUpAction, initialState);

  if (state.status === "success") {
    return (
      <div className="space-y-5">
        <FormAlert tone="success">{messages.feedback[state.code]}</FormAlert>
        <Link
          href={withNextParam(authPath(locale, "login"), next)}
          className={buttonVariants({ size: "lg", className: "w-full" })}
        >
          {messages.signup.loginLink}
        </Link>
        <p className="text-muted text-center text-xs leading-relaxed">
          {messages.signup.freeNote}
        </p>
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

  const displayNameError = fieldErrors?.displayName
    ? messages.feedback[fieldErrors.displayName]
    : null;
  const emailError = fieldErrors?.email ? messages.feedback[fieldErrors.email] : null;
  const passwordError = fieldErrors?.password
    ? messages.feedback[fieldErrors.password]
    : null;
  const confirmPasswordError = fieldErrors?.confirmPassword
    ? messages.feedback[fieldErrors.confirmPassword]
    : null;

  const values = state.status === "error" ? state.values : undefined;

  return (
    <form action={formAction} noValidate className="space-y-5">
      <input type="hidden" name="locale" value={locale} />
      {next ? <input type="hidden" name="next" value={next} /> : null}

      {unavailable ? (
        <FormAlert tone="error">
          <span className="font-medium">{messages.common.unavailableTitle}</span>
          <span className="mt-1 block">{messages.common.unavailableText}</span>
        </FormAlert>
      ) : null}
      {topErrorCode ? <FormAlert tone="error">{messages.feedback[topErrorCode]}</FormAlert> : null}

      <fieldset disabled={unavailable} className="min-w-0 space-y-4 border-0 p-0">
        <div className="space-y-1.5">
          <label htmlFor="signup-name" className="text-foreground/90 block text-sm font-medium">
            {messages.fields.displayName}
          </label>
          <input
            id="signup-name"
            name="displayName"
            type="text"
            autoComplete="name"
            maxLength={80}
            disabled={unavailable}
            defaultValue={values?.displayName ?? ""}
            aria-invalid={displayNameError ? true : undefined}
            aria-describedby={
              displayNameError ? "signup-name-hint signup-name-error" : "signup-name-hint"
            }
            className={inputClassName}
          />
          <p id="signup-name-hint" className="text-muted text-xs leading-relaxed">
            {messages.fields.displayNameHint}
          </p>
          <FieldError id="signup-name-error" message={displayNameError} />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="signup-email" className="text-foreground/90 block text-sm font-medium">
            {messages.fields.email}
          </label>
          <input
            id="signup-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={254}
            disabled={unavailable}
            defaultValue={values?.email ?? ""}
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? "signup-email-error" : undefined}
            className={inputClassName}
          />
          <FieldError id="signup-email-error" message={emailError} />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="signup-password"
            className="text-foreground/90 block text-sm font-medium"
          >
            {messages.fields.password}
          </label>
          <PasswordInput
            id="signup-password"
            name="password"
            autoComplete="new-password"
            invalid={Boolean(passwordError)}
            describedBy={
              passwordError
                ? "signup-password-hint signup-password-error"
                : "signup-password-hint"
            }
            disabled={unavailable}
            showLabel={messages.common.showPassword}
            hideLabel={messages.common.hidePassword}
          />
          <p id="signup-password-hint" className="text-muted text-xs leading-relaxed">
            {messages.fields.passwordHint}
          </p>
          <FieldError id="signup-password-error" message={passwordError} />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="signup-confirm-password"
            className="text-foreground/90 block text-sm font-medium"
          >
            {messages.fields.confirmPassword}
          </label>
          <PasswordInput
            id="signup-confirm-password"
            name="confirmPassword"
            autoComplete="new-password"
            invalid={Boolean(confirmPasswordError)}
            describedBy={
              confirmPasswordError ? "signup-confirm-password-error" : undefined
            }
            disabled={unavailable}
            showLabel={messages.common.showPassword}
            hideLabel={messages.common.hidePassword}
          />
          <FieldError
            id="signup-confirm-password-error"
            message={confirmPasswordError}
          />
        </div>

        <div className="pt-1">
          <SubmitButton
            label={messages.signup.submit}
            pendingLabel={messages.signup.submitting}
            disabled={unavailable}
          />
        </div>
      </fieldset>

      <p className="text-muted border-t border-line/60 pt-5 text-center text-sm">
        {messages.signup.hasAccount}{" "}
        <Link
          href={withNextParam(authPath(locale, "login"), next)}
          className={linkClassName}
        >
          {messages.signup.loginLink}
        </Link>
      </p>
    </form>
  );
}
