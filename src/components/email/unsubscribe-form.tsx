"use client";

import { useActionState } from "react";

import { FormAlert } from "@/components/auth/form-alert";
import { SubmitButton } from "@/components/auth/submit-button";
import type { Dictionary } from "@/lib/i18n/types";
import { unsubscribeAction } from "@/server/actions/unsubscribe";

type UnsubscribeFormProps = { token: string; copy: Dictionary["unsubscribe"] };

export function UnsubscribeForm({ token, copy }: UnsubscribeFormProps) {
  const [state, formAction] = useActionState(unsubscribeAction, "idle");

  if (state === "ok") {
    return <FormAlert tone="success">{copy.done}</FormAlert>;
  }

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="token" value={token} />
      {state === "idle" ? null : <FormAlert tone="error">{copy.errors[state]}</FormAlert>}
      <SubmitButton label={copy.confirm} pendingLabel={copy.pending} />
    </form>
  );
}
