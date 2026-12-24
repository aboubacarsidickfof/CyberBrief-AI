"use client";

import { useActionState } from "react";

import { FormAlert } from "@/components/auth/form-alert";
import { SubmitButton } from "@/components/auth/submit-button";
import type { Dictionary } from "@/lib/i18n/types";
import { confirmAction } from "@/server/actions/newsletter";

type ConfirmationFormProps = { token: string; copy: Dictionary["newsletter"]["confirmation"] };

export function ConfirmationForm({ token, copy }: ConfirmationFormProps) {
  const [state, formAction] = useActionState(confirmAction, "idle");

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
