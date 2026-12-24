"use client";

import {
  startTransition,
  useActionState,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import { FormAlert } from "@/components/auth/form-alert";
import { FieldError } from "@/components/auth/form-field";
import { inputClassName } from "@/components/auth/form-styles";
import { buttonVariants } from "@/components/ui/button";
import type { Dictionary } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import type { ReviewFieldErrors, ReviewIntent, ReviewTextField } from "@/lib/validation/admin";
import { reviewArticleAction } from "@/server/actions/admin-articles";
import type { ArticleStatus, CriticalityLevel } from "@/types/database";

type ReviewCopy = Dictionary["admin"]["review"];

type ArticleReviewFormProps = {
  articleId: string;
  version: string;
  status: ArticleStatus;
  intents: readonly ReviewIntent[];
  values: Record<ReviewTextField, string>;
  criticality: CriticalityLevel | null;
  isPremium: boolean;
  categories: { id: string; name: string }[];
  selectedCategoryIds: string[];
  copy: ReviewCopy;
  criticalityCopy: Dictionary["news"]["criticality"];
  children: ReactNode;
};

const TEXT_FIELDS: {
  name: ReviewTextField;
  rows: number;
  hint?: "listHint" | "glossaryHint" | "referencesHint";
}[] = [
  { name: "summary", rows: 4 },
  { name: "technical_analysis", rows: 12 },
  { name: "deep_analysis", rows: 8 },
  { name: "confirmed_facts", rows: 4, hint: "listHint" },
  { name: "hypotheses", rows: 3, hint: "listHint" },
  { name: "potential_impacts", rows: 3, hint: "listHint" },
  { name: "affected_audiences", rows: 3, hint: "listHint" },
  { name: "defensive_recommendations", rows: 4, hint: "listHint" },
  { name: "glossary", rows: 4, hint: "glossaryHint" },
  { name: "reference_links", rows: 3, hint: "referencesHint" },
];

const LEVELS = ["low", "medium", "high", "critical"] as const;
const textareaClassName = cn(inputClassName, "h-auto resize-y py-2.5 leading-relaxed");
const labelClassName = "text-foreground/90 block text-sm font-medium";

/** Conserve le résultat de l'action quand une nouvelle version recharge les champs. */
export function ArticleReviewForm(props: ArticleReviewFormProps) {
  const [state, dispatch, pending] = useActionState(reviewArticleAction, { status: "idle" });
  const { copy } = props;

  const alert =
    state.status === "success" ? (
      <FormAlert tone="success">{copy.success[state.intent]}</FormAlert>
    ) : state.status === "error" ? (
      <FormAlert tone="error">{copy.errors[state.code]}</FormAlert>
    ) : null;

  return (
    <ReviewFields
      key={props.version}
      {...props}
      alert={alert}
      errors={state.status === "error" ? (state.fieldErrors ?? {}) : {}}
      pending={pending}
      dispatch={dispatch}
    />
  );
}

type ReviewFieldsProps = ArticleReviewFormProps & {
  alert: ReactNode;
  errors: ReviewFieldErrors;
  pending: boolean;
  dispatch: (formData: FormData) => void;
};

function ReviewFields({
  articleId,
  version,
  status,
  intents,
  values,
  criticality,
  isPremium,
  categories,
  selectedCategoryIds,
  copy,
  criticalityCopy,
  children,
  alert,
  errors,
  pending,
  dispatch,
}: ReviewFieldsProps) {
  const editable = intents.includes("save");
  const [reasonMissing, setReasonMissing] = useState(false);

  // `onSubmit` plutôt que `action` : React viderait la saisie après une erreur.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pending) {
      return;
    }

    const form = event.currentTarget;
    const { submitter } = event.nativeEvent as SubmitEvent;
    const formData = new FormData(form, submitter);

    if (formData.get("intent") === "reject" && !String(formData.get("reason")).trim()) {
      setReasonMissing(true);
      return;
    }

    setReasonMissing(false);
    form.querySelectorAll("dialog").forEach((dialog) => dialog.close());
    startTransition(() => dispatch(formData));
  }

  const describe = (name: ReviewTextField, hint?: string) =>
    [hint ? `${name}-hint` : "", errors[name] ? `${name}-error` : ""].filter(Boolean).join(" ") ||
    undefined;
  const messageFor = (name: keyof ReviewFieldErrors) => {
    const code = errors[name];
    return code ? copy.fieldErrors[code] : null;
  };

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]"
    >
      <input type="hidden" name="articleId" value={articleId} />
      <input type="hidden" name="version" value={version} />

      <section className="border-line/80 bg-surface/40 rounded-2xl border p-5 sm:p-7">
        <h2 className="text-lg font-semibold">{copy.contentTitle}</h2>
        <fieldset disabled={!editable} className="mt-5 min-w-0 space-y-5">
          <div className="space-y-1.5">
            <label htmlFor="title" className={labelClassName}>
              {copy.fields.title}
            </label>
            <input
              id="title"
              name="title"
              defaultValue={values.title}
              aria-invalid={errors.title ? true : undefined}
              aria-describedby={describe("title")}
              className={inputClassName}
            />
            <FieldError id="title-error" message={messageFor("title")} />
          </div>

          {TEXT_FIELDS.map(({ name, rows, hint }) => (
            <div key={name} className="space-y-1.5">
              <label htmlFor={name} className={labelClassName}>
                {copy.fields[name]}
              </label>
              {hint ? (
                <p id={`${name}-hint`} className="text-muted text-xs">
                  {copy[hint]}
                </p>
              ) : null}
              <textarea
                id={name}
                name={name}
                rows={rows}
                defaultValue={values[name]}
                aria-invalid={errors[name] ? true : undefined}
                aria-describedby={describe(name, hint)}
                className={textareaClassName}
              />
              <FieldError id={`${name}-error`} message={messageFor(name)} />
            </div>
          ))}

          <div className="space-y-1.5">
            <label htmlFor="criticality" className={labelClassName}>
              {criticalityCopy.label}
            </label>
            <select
              id="criticality"
              name="criticality"
              defaultValue={criticality ?? ""}
              className={inputClassName}
            >
              <option value="">{copy.noCriticality}</option>
              {LEVELS.map((level) => (
                <option key={level} value={level}>
                  {criticalityCopy[level]}
                </option>
              ))}
            </select>
          </div>

          <fieldset>
            <legend className={labelClassName}>{copy.categories}</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {categories.map((category) => (
                <label key={category.id} className="flex items-center gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    name="categoryIds"
                    value={category.id}
                    defaultChecked={selectedCategoryIds.includes(category.id)}
                    className="accent-accent size-4"
                  />
                  {category.name}
                </label>
              ))}
            </div>
          </fieldset>

          <label className="flex items-center gap-2.5 text-sm font-medium">
            <input
              type="checkbox"
              name="isPremium"
              defaultChecked={isPremium}
              className="accent-accent size-4"
            />
            {copy.premium}
          </label>
        </fieldset>
      </section>

      <div className="space-y-5">
        <section className="border-line/80 bg-surface/95 flex flex-col gap-3 rounded-2xl border p-5 lg:sticky lg:top-20 lg:z-10">
          <h2 className="text-base font-semibold">{copy.actionsTitle}</h2>
          {alert}
          {editable ? (
            // Premier bouton du formulaire : la touche Entrée enregistre, sans publier.
            <button
              type="submit"
              name="intent"
              value="save"
              disabled={pending}
              className={buttonVariants({
                variant: status === "published" ? "primary" : "secondary",
                className: "w-full disabled:opacity-60",
              })}
            >
              {pending ? copy.pending : copy.save}
            </button>
          ) : null}
          {intents.includes("publish") ? (
            <ConfirmButton
              intent="publish"
              variant="primary"
              label={copy.publish}
              title={copy.publishTitle}
              text={copy.publishText}
              confirm={copy.publishConfirm}
              cancel={copy.cancel}
              pending={pending}
            />
          ) : null}
          {intents.includes("reject") ? (
            <ConfirmButton
              intent="reject"
              variant="ghost"
              label={copy.reject}
              title={copy.rejectTitle}
              text={copy.rejectText}
              confirm={copy.rejectConfirm}
              cancel={copy.cancel}
              pending={pending}
            >
              <label htmlFor="reason" className={labelClassName}>
                {copy.rejectReason}
              </label>
              <textarea
                id="reason"
                name="reason"
                rows={3}
                maxLength={500}
                aria-invalid={reasonMissing || undefined}
                aria-describedby={reasonMissing ? "reason-error" : undefined}
                className={textareaClassName}
              />
              <FieldError
                id="reason-error"
                message={reasonMissing ? copy.fieldErrors.required : null}
              />
            </ConfirmButton>
          ) : null}
          {status === "published" ? (
            <ConfirmButton
              intent="to_review"
              variant="ghost"
              label={copy.unpublish}
              title={copy.unpublishTitle}
              text={copy.unpublishText}
              confirm={copy.unpublishConfirm}
              cancel={copy.cancel}
              pending={pending}
            />
          ) : intents.includes("to_review") ? (
            <button
              type="submit"
              name="intent"
              value="to_review"
              disabled={pending}
              className={buttonVariants({ className: "w-full disabled:opacity-60" })}
            >
              {pending ? copy.pending : copy.reopen}
            </button>
          ) : null}
        </section>
        {children}
      </div>
    </form>
  );
}

type ConfirmButtonProps = {
  intent: ReviewIntent;
  variant: "primary" | "ghost";
  label: string;
  title: string;
  text: string;
  confirm: string;
  cancel: string;
  pending: boolean;
  children?: ReactNode;
};

/** Bouton suivi d'une confirmation dans une boîte de dialogue native. */
function ConfirmButton({
  intent,
  variant,
  label,
  title,
  text,
  confirm,
  cancel,
  pending,
  children,
}: ConfirmButtonProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => dialogRef.current?.showModal()}
        className={buttonVariants({ variant, className: "w-full disabled:opacity-60" })}
      >
        {label}
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="border-line bg-surface text-foreground m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border p-6 backdrop:bg-black/60"
      >
        <div className="space-y-3">
          <h3 id={titleId} className="text-lg font-semibold">
            {title}
          </h3>
          <p className="text-muted text-sm leading-relaxed">{text}</p>
          {children}
          <div className="flex flex-wrap justify-end gap-3 pt-3">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              {cancel}
            </button>
            <button
              type="submit"
              name="intent"
              value={intent}
              className={buttonVariants({ size: "sm" })}
            >
              {confirm}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
