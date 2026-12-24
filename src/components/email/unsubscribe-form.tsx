"use client";

import { useActionState } from "react";

import { FormAlert } from "@/components/auth/form-alert";
import { SubmitButton } from "@/components/auth/submit-button";
import type { Dictionary } from "@/lib/i18n/types";
import type { EmailList } from "@/lib/validation/emails";
import { unsubscribeAction } from "@/server/actions/unsubscribe";

type UnsubscribeFormProps = { token: string; list: EmailList; copy: Dictionary["unsubscribe"] };

export function UnsubscribeForm({ token, list, copy }: UnsubscribeFormProps) {
  const [state, formAction] = useActionState(unsubscribeAction, "idle");

  if (state === "ok") {
    return <FormAlert tone="success">{copy.lists[list].done}</FormAlert>;
  }

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="list" value={list} />
      <p className="text-sm leading-relaxed">{copy.lists[list].text}</p>
      {state === "idle" ? null : <FormAlert tone="error">{copy.errors[state]}</FormAlert>}
      <SubmitButton label={copy.confirm} pendingLabel={copy.pending} />
    </form>
  );
}
