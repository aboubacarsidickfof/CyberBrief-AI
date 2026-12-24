"use client";

import {
  startTransition,
  useActionState,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
} from "react";

import { FormAlert } from "@/components/auth/form-alert";
import { FieldError } from "@/components/auth/form-field";
import { inputClassName } from "@/components/auth/form-styles";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import type { SourceFieldErrors } from "@/lib/validation/admin-sources";
import { saveSourceAction } from "@/server/actions/admin-sources";
import type { SourceKind } from "@/types/database";

type SourceFormProps = {
  locale: Locale;
  /** `null` : création. */
  target: { id: string; version: string } | null;
  values: Record<"name" | "slug" | "url" | "feed_url" | "gmail_label" | "reliability", string> & {
    kind: SourceKind;
  };
  isActive: boolean;
  copy: Dictionary["admin"]["sources"];
};

type FieldName = keyof SourceFormProps["values"];

const labelClassName = "text-foreground/90 block text-sm font-medium";

/** Conserve le résultat de l'action quand une nouvelle version recharge les champs. */
export function SourceForm(props: SourceFormProps) {
  const [state, dispatch, pending] = useActionState(saveSourceAction, { status: "idle" });
  const { copy } = props;

  return (
    <SourceFields
      key={props.target?.version ?? "new"}
      {...props}
      errors={state.status === "error" ? (state.fieldErrors ?? {}) : {}}
      pending={pending}
      dispatch={dispatch}
      alert={
        state.status === "success" ? (
          <FormAlert tone="success">{copy.saved}</FormAlert>
        ) : state.status === "error" ? (
          <FormAlert tone="error">{copy.errors[state.code]}</FormAlert>
        ) : null
      }
    />
  );
}

type SourceFieldsProps = SourceFormProps & {
  errors: SourceFieldErrors;
  pending: boolean;
  dispatch: (formData: FormData) => void;
  alert: ReactNode;
};

function SourceFields({
  locale,
  target,
  values,
  isActive,
  copy,
  errors,
  pending,
  dispatch,
  alert,
}: SourceFieldsProps) {
  // `onSubmit` plutôt que `action` : React viderait la saisie après une erreur.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!pending) {
      const formData = new FormData(event.currentTarget);
      startTransition(() => dispatch(formData));
    }
  }

  const control = (name: FieldName, hint?: string) => ({
    id: name,
    name,
    defaultValue: values[name],
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby":
      [hint ? `${name}-hint` : "", errors[name] ? `${name}-error` : ""].filter(Boolean).join(" ") ||
      undefined,
    className: inputClassName,
  });
  const field = (name: FieldName, element: ReactNode, hint?: string) => {
    const code = errors[name];

    return (
      <div className="space-y-1.5">
        <label htmlFor={name} className={labelClassName}>
          {copy.fields[name]}
        </label>
        {element}
        {hint ? (
          <p id={`${name}-hint`} className="text-muted text-xs">
            {hint}
          </p>
        ) : null}
        <FieldError id={`${name}-error`} message={code ? copy.fieldErrors[code] : null} />
      </div>
    );
  };
  const input = (name: FieldName, hint?: string, props?: ComponentProps<"input">) =>
    field(name, <input {...control(name, hint)} {...props} />, hint);

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className="border-line/80 bg-surface/40 space-y-5 rounded-2xl border p-5 sm:p-7"
    >
      <input type="hidden" name="locale" value={locale} />
      {target ? (
        <>
          <input type="hidden" name="sourceId" value={target.id} />
          <input type="hidden" name="version" value={target.version} />
        </>
      ) : null}
      {input("name")}
      {target
        ? input("slug", copy.hints.slugLocked, { disabled: true })
        : input("slug", copy.hints.slug, { autoCapitalize: "none", spellCheck: false })}
      <div className="grid gap-5 sm:grid-cols-2">
        {field(
          "kind",
          <select {...control("kind")}>
            {(Object.keys(copy.kinds) as SourceKind[]).map((kind) => (
              <option key={kind} value={kind}>
                {copy.kinds[kind]}
              </option>
            ))}
          </select>,
        )}
        {field(
          "reliability",
          <select {...control("reliability")}>
            <option value="">{copy.noReliability}</option>
            {[1, 2, 3, 4, 5].map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </select>,
        )}
      </div>
      {input("url", undefined, { type: "url", placeholder: "https://" })}
      {input("feed_url", copy.hints.feed_url, { type: "url", placeholder: "https://" })}
      {input("gmail_label")}
      <div className="space-y-1.5">
        <label className="flex items-center gap-2.5 text-sm font-medium">
          <input
            type="checkbox"
            name="isActive"
            defaultChecked={isActive}
            aria-describedby="isActive-hint"
            className="accent-accent size-4"
          />
          {copy.isActive}
        </label>
        <p id="isActive-hint" className="text-muted text-xs">
          {copy.hints.active}
        </p>
      </div>
      {alert}
      <button
        type="submit"
        disabled={pending}
        className={buttonVariants({ className: "disabled:opacity-60" })}
      >
        {pending ? copy.pending : target ? copy.save : copy.create}
      </button>
    </form>
  );
}
