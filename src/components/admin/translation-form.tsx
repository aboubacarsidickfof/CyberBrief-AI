"use client";

import { startTransition, useActionState, type FormEvent, type ReactNode } from "react";

import { ConfirmButton } from "@/components/admin/confirm-button";
import { FormAlert } from "@/components/auth/form-alert";
import { FieldError } from "@/components/auth/form-field";
import { textareaClassName } from "@/components/auth/form-styles";
import { buttonVariants } from "@/components/ui/button";
import type { Dictionary } from "@/lib/i18n/types";
import type { TranslatedField, TranslationFieldErrors } from "@/lib/validation/admin-translations";
import {
  manageTranslationAction,
  prepareTranslationAction,
} from "@/server/actions/admin-translations";

type TranslationCopy = Dictionary["admin"]["translation"];

const ROWS: Record<TranslatedField, number> = {
  title: 2,
  summary: 5,
  technical_analysis: 14,
  deep_analysis: 14,
  confirmed_facts: 5,
  hypotheses: 4,
  potential_impacts: 4,
  affected_audiences: 4,
  defensive_recommendations: 5,
  glossary: 5,
};

/** Un appel IA par clic ; remplacer un brouillon demande confirmation. */
export function PrepareTranslation({
  articleId,
  version,
  copy,
  cancel,
}: {
  articleId: string;
  version: string;
  copy: TranslationCopy;
  cancel: string;
}) {
  const [state, dispatch, pending] = useActionState(prepareTranslationAction, { status: "idle" });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!pending) {
      const form = event.currentTarget;
      const { submitter } = event.nativeEvent as SubmitEvent;
      const formData = new FormData(form, submitter);
      form.querySelectorAll("dialog").forEach((dialog) => dialog.close());
      startTransition(() => dispatch(formData));
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="border-line/80 bg-surface/40 space-y-4 rounded-2xl border p-5 sm:max-w-2xl"
    >
      <input type="hidden" name="articleId" value={articleId} />
      <input type="hidden" name="version" value={version} />
      <p className="text-foreground/90 text-sm">{copy.prepareHint}</p>
      {state.status === "success" ? <FormAlert tone="success">{copy.prepared}</FormAlert> : null}
      {state.status === "error" ? (
        <FormAlert tone="error">{copy.prepareErrors[state.code]}</FormAlert>
      ) : null}
      {version ? (
        <ConfirmButton
          intent="prepare"
          variant="secondary"
          label={pending ? copy.preparing : copy.prepareAgain}
          title={copy.replaceTitle}
          text={copy.replaceText}
          confirm={copy.replaceConfirm}
          cancel={cancel}
          pending={pending}
        />
      ) : (
        <button
          type="submit"
          disabled={pending}
          className={buttonVariants({ className: "w-full disabled:opacity-60" })}
        >
          {pending ? copy.preparing : copy.prepare}
        </button>
      )}
    </form>
  );
}

type TranslationFormProps = {
  articleId: string;
  version: string;
  isPublished: boolean;
  sourceFingerprint: string;
  french: Record<TranslatedField, string>;
  values: Record<TranslatedField, string>;
  copy: TranslationCopy;
  reviewCopy: Dictionary["admin"]["review"];
};

/** Conserve le résultat de l'action quand une nouvelle version recharge les champs. */
export function TranslationForm(props: TranslationFormProps) {
  const [state, dispatch, pending] = useActionState(manageTranslationAction, { status: "idle" });
  const { copy } = props;

  return (
    <TranslationFields
      key={`${props.version}-${props.sourceFingerprint}`}
      {...props}
      errors={state.status === "error" ? (state.fieldErrors ?? {}) : {}}
      pending={pending}
      dispatch={dispatch}
      alert={
        state.status === "success" ? (
          <FormAlert tone="success">{copy.success[state.intent]}</FormAlert>
        ) : state.status === "error" ? (
          <FormAlert tone="error">{copy.errors[state.code]}</FormAlert>
        ) : null
      }
    />
  );
}

type TranslationFieldsProps = TranslationFormProps & {
  errors: TranslationFieldErrors;
  pending: boolean;
  dispatch: (formData: FormData) => void;
  alert: ReactNode;
};

function TranslationFields({
  articleId,
  version,
  isPublished,
  sourceFingerprint,
  french,
  values,
  copy,
  reviewCopy,
  errors,
  pending,
  dispatch,
  alert,
}: TranslationFieldsProps) {
  // `onSubmit` plutôt que `action` : React viderait la saisie après une erreur.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!pending) {
      const form = event.currentTarget;
      const { submitter } = event.nativeEvent as SubmitEvent;
      const formData = new FormData(form, submitter);
      form.querySelectorAll("dialog").forEach((dialog) => dialog.close());
      startTransition(() => dispatch(formData));
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-6">
      <input type="hidden" name="articleId" value={articleId} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="sourceFingerprint" value={sourceFingerprint} />

      {(Object.keys(ROWS) as TranslatedField[]).map((name) => {
        const code = errors[name];

        return (
          <section
            key={name}
            aria-labelledby={`${name}-label`}
            className="border-line/80 bg-surface/40 rounded-2xl border p-5"
          >
            <h2 id={`${name}-label`} className="text-base font-semibold">
              {reviewCopy.fields[name]}
            </h2>
            <div className="mt-3 grid gap-4 lg:grid-cols-2">
              <div className="min-w-0 space-y-1.5">
                <p className="text-muted text-xs">{copy.french}</p>
                <div
                  tabIndex={0}
                  role="region"
                  aria-label={`${reviewCopy.fields[name]}, ${copy.french}`}
                  className="border-line/70 bg-background/40 text-foreground/90 max-h-96 overflow-y-auto rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed break-words whitespace-pre-line"
                >
                  {french[name] || "—"}
                </div>
              </div>
              <div className="min-w-0 space-y-1.5">
                <label htmlFor={name} className="text-muted block text-xs">
                  {copy.english}
                  <span className="sr-only"> : {reviewCopy.fields[name]}</span>
                </label>
                <textarea
                  id={name}
                  name={name}
                  lang="en"
                  rows={ROWS[name]}
                  defaultValue={values[name]}
                  aria-invalid={code ? true : undefined}
                  aria-describedby={code ? `${name}-error` : undefined}
                  className={textareaClassName}
                />
                <FieldError
                  id={`${name}-error`}
                  message={code ? reviewCopy.fieldErrors[code] : null}
                />
              </div>
            </div>
          </section>
        );
      })}

      <section className="border-line/80 bg-surface/95 space-y-3 rounded-2xl border p-5 sm:max-w-2xl">
        {alert}
        <button
          type="submit"
          name="intent"
          value="save"
          disabled={pending}
          className={buttonVariants({
            variant: isPublished ? "primary" : "secondary",
            className: "w-full disabled:opacity-60",
          })}
        >
          {pending ? reviewCopy.pending : reviewCopy.save}
        </button>
        {isPublished ? (
          <ConfirmButton
            intent="unpublish"
            variant="ghost"
            label={copy.unpublish}
            title={copy.unpublishTitle}
            text={copy.unpublishText}
            confirm={copy.unpublishConfirm}
            cancel={reviewCopy.cancel}
            pending={pending}
          />
        ) : (
          <ConfirmButton
            intent="publish"
            variant="primary"
            label={copy.publish}
            title={copy.publishTitle}
            text={copy.publishText}
            confirm={copy.publishConfirm}
            cancel={reviewCopy.cancel}
            pending={pending}
          />
        )}
      </section>
    </form>
  );
}
