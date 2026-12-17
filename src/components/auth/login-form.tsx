"use client";

import Link from "next/link";
import { useActionState } from "react";

import { FieldError } from "@/components/auth/form-field";
import { FormAlert, type AlertTone } from "@/components/auth/form-alert";
import { inputClassName, linkClassName } from "@/components/auth/form-styles";
import { PasswordInput } from "@/components/auth/password-input";
import { SubmitButton } from "@/components/auth/submit-button";
import { loginAction } from "@/lib/auth/actions";
import { authPath, withNextParam } from "@/lib/auth/paths";
import type { Locale } from "@/lib/i18n/config";
import type { AuthMessages } from "@/lib/i18n/types";
import type { AuthErrorCode, AuthFormState } from "@/lib/validation/auth";

const initialState: AuthFormState = { status: "idle" };

export type AuthNotice = {
  code: AuthErrorCode;
  tone: AlertTone;
};

type LoginFormProps = {
  locale: Locale;
  next?: string;
  messages: AuthMessages;
  unavailable: boolean;
  initialNotice?: AuthNotice | null;
};

export function LoginForm({
  locale,
  next,
  messages,
  unavailable,
  initialNotice,
}: LoginFormProps) {
  const [state, formAction] = useActionState(loginAction, initialState);

  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;
  const hasFieldError = Boolean(
    fieldErrors && Object.entries(fieldErrors).some(([field]) => field !== "form"),
  );
  const topErrorCode =
    state.status === "error"
      ? (fieldErrors?.form ?? (hasFieldError ? null : state.code))
      : null;
  const notice: AuthNotice | null =
    state.status === "idle" && initialNotice ? initialNotice : null;
  const emailError = fieldErrors?.email ? messages.feedback[fieldErrors.email] : null;
  const passwordError = fieldErrors?.password
    ? messages.feedback[fieldErrors.password]
    : null;
  const emailValue = state.status === "error" ? (state.values?.email ?? "") : "";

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
      {notice ? (
        <FormAlert tone={notice.tone}>{messages.feedback[notice.code]}</FormAlert>
      ) : null}

      <fieldset disabled={unavailable} className="min-w-0 space-y-4 border-0 p-0">
        <div className="space-y-1.5">
          <label htmlFor="login-email" className="text-foreground/90 block text-sm font-medium">
            {messages.fields.email}
          </label>
          <input
            id="login-email"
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
            aria-describedby={emailError ? "login-email-error" : undefined}
            className={inputClassName}
          />
          <FieldError id="login-email-error" message={emailError} />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="login-password"
            className="text-foreground/90 block text-sm font-medium"
          >
            {messages.fields.password}
          </label>
          <PasswordInput
            id="login-password"
            name="password"
            autoComplete="current-password"
            invalid={Boolean(passwordError)}
            describedBy={passwordError ? "login-password-error" : undefined}
            disabled={unavailable}
            showLabel={messages.common.showPassword}
            hideLabel={messages.common.hidePassword}
          />
          <FieldError id="login-password-error" message={passwordError} />
        </div>

        <div className="pt-1">
          <SubmitButton
            label={messages.login.submit}
            pendingLabel={messages.login.submitting}
            disabled={unavailable}
          />
        </div>
      </fieldset>

      <div className="flex flex-col gap-3 border-t border-line/60 pt-5 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <Link href={authPath(locale, "forgotPassword")} className={linkClassName}>
          {messages.login.forgotLink}
        </Link>
        <p className="text-muted">
          {messages.login.noAccount}{" "}
          <Link
            href={withNextParam(authPath(locale, "signup"), next)}
            className={linkClassName}
          >
            {messages.login.signupLink}
          </Link>
        </p>
      </div>
    </form>
  );
}
