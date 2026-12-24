"use client";

import { startTransition, useActionState, useId, type FormEvent } from "react";

import { FormAlert } from "@/components/auth/form-alert";
import { inputClassName } from "@/components/auth/form-styles";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { subscribeAction } from "@/server/actions/newsletter";

type SubscribeFormProps = { locale: Locale; copy: Dictionary["newsletter"] };

export function SubscribeForm({ locale, copy }: SubscribeFormProps) {
  const id = useId();
  const [state, dispatch, pending] = useActionState(subscribeAction, "idle");

  // Envoi sans réinitialiser la saisie en cas d'erreur.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!pending) {
      const formData = new FormData(event.currentTarget);
      startTransition(() => dispatch(formData));
    }
  }

  if (state === "ok") {
    return <FormAlert tone="info">{copy.requested}</FormAlert>;
  }

  return (
    <form action={dispatch} onSubmit={handleSubmit} className="space-y-3">
      <input type="hidden" name="locale" value={locale} />
      <label htmlFor={id} className="text-sm font-medium">
        {copy.email}
      </label>
      <div className="mt-2 flex flex-col gap-3 sm:flex-row">
        <input
          id={id}
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="email"
          aria-describedby={`${id}-hint`}
          aria-invalid={state === "invalid_email" ? true : undefined}
          className={inputClassName}
        />
        <button
          type="submit"
          disabled={pending}
          className={buttonVariants({ className: "shrink-0 disabled:opacity-60" })}
        >
          {pending ? copy.pending : copy.submit}
        </button>
      </div>
      {state === "idle" ? null : <FormAlert tone="error">{copy.errors[state]}</FormAlert>}
      <p id={`${id}-hint`} className="text-muted text-xs leading-relaxed">
        {copy.hint}
      </p>
    </form>
  );
}
