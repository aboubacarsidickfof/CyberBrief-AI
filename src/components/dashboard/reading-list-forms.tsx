"use client";

import { X } from "lucide-react";
import { useActionState, useRef } from "react";

import { FormAlert } from "@/components/auth/form-alert";
import { buttonVariants } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import type { AccountRouteKey } from "@/lib/auth/paths";
import type { Dictionary } from "@/lib/i18n/types";
import {
  changeHistoryAction,
  setBookmarkAction,
  type ReadingListActionState,
} from "@/server/actions/reading-list";

type Errors = Dictionary["dashboard"]["errors"];

export function ReadingListError({
  state,
  errors,
}: {
  state: ReadingListActionState;
  errors: Errors;
}) {
  return state === "idle" || state === "ok" ? null : (
    <FormAlert tone="error">{errors[state]}</FormAlert>
  );
}

type RemoveEntryFormProps = {
  list: AccountRouteKey;
  articleId: string;
  label: string;
  accessibleLabel: string;
  errors: Errors;
};

export function RemoveEntryForm({
  list,
  articleId,
  label,
  accessibleLabel,
  errors,
}: RemoveEntryFormProps) {
  const [state, action, pending] = useActionState(
    list === "bookmarks" ? setBookmarkAction : changeHistoryAction,
    "idle",
  );

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="articleId" value={articleId} />
      {list === "bookmarks" ? (
        <input type="hidden" name="saved" value="false" />
      ) : (
        <input type="hidden" name="intent" value="remove" />
      )}
      <button
        type="submit"
        disabled={pending}
        aria-label={accessibleLabel}
        className={buttonVariants({
          variant: "ghost",
          size: "sm",
          className: "disabled:opacity-60",
        })}
      >
        <X className="size-3.5" aria-hidden="true" />
        {label}
      </button>
      <ReadingListError state={state} errors={errors} />
    </form>
  );
}

export function ClearHistoryForm({
  copy,
  errors,
}: {
  copy: Dictionary["dashboard"]["history"];
  errors: Errors;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(
    (previous: ReadingListActionState, formData: FormData) => {
      formRef.current?.querySelector("dialog")?.close();
      return changeHistoryAction(previous, formData);
    },
    "idle",
  );

  return (
    <form ref={formRef} action={action} className="space-y-2">
      <ConfirmButton
        intent="clear"
        variant="secondary"
        label={copy.clear}
        title={copy.clearTitle}
        text={copy.clearText}
        confirm={copy.clearConfirm}
        cancel={copy.cancel}
        pending={pending}
      />
      <ReadingListError state={state} errors={errors} />
    </form>
  );
}
