"use client";

import Link from "next/link";
import {
  startTransition,
  useActionState,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
} from "react";

import { FormAlert } from "@/components/auth/form-alert";
import { FieldError } from "@/components/auth/form-field";
import { inputClassName, linkClassName, textareaClassName } from "@/components/auth/form-styles";
import { buttonVariants } from "@/components/ui/button";
import { adminCategoryPath } from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import type { CategoryField, CategoryFieldErrors } from "@/lib/validation/admin-categories";
import { saveCategoryAction } from "@/server/actions/admin-categories";

type CategoryFormProps = {
  locale: Locale;
  /** `null` : création. */
  target: { id: string; version: string } | null;
  values: Record<CategoryField, string>;
  isActive: boolean;
  copy: Dictionary["admin"]["categories"];
};

/** Conserve le résultat de l'action quand une nouvelle version recharge les champs. */
export function CategoryForm(props: CategoryFormProps) {
  const [state, dispatch, pending] = useActionState(saveCategoryAction, { status: "idle" });
  const { copy } = props;

  return (
    <CategoryFields
      key={props.target?.version ?? "new"}
      {...props}
      errors={state.status === "error" ? (state.fieldErrors ?? {}) : {}}
      pending={pending}
      dispatch={dispatch}
      alert={
        state.status === "success" ? (
          <FormAlert tone="success">{copy.saved}</FormAlert>
        ) : state.status === "error" ? (
          <FormAlert tone="error">
            {copy.errors[state.code]}{" "}
            {state.categoryId ? (
              <Link
                href={adminCategoryPath(props.locale, state.categoryId)}
                className={linkClassName}
              >
                {copy.openCreated}
              </Link>
            ) : null}
          </FormAlert>
        ) : null
      }
    />
  );
}

type CategoryFieldsProps = CategoryFormProps & {
  errors: CategoryFieldErrors;
  pending: boolean;
  dispatch: (formData: FormData) => void;
  alert: ReactNode;
};

function CategoryFields({
  locale,
  target,
  values,
  isActive,
  copy,
  errors,
  pending,
  dispatch,
  alert,
}: CategoryFieldsProps) {
  // `onSubmit` plutôt que `action` : React viderait la saisie après une erreur.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!pending) {
      const formData = new FormData(event.currentTarget);
      startTransition(() => dispatch(formData));
    }
  }

  const field = (
    name: CategoryField,
    {
      hint,
      multiline,
      ...props
    }: ComponentProps<"input"> & { hint?: string; multiline?: boolean } = {},
  ) => {
    const code = errors[name];
    const control = {
      id: name,
      name,
      defaultValue: values[name],
      "aria-invalid": code ? true : undefined,
      "aria-describedby":
        [hint ? `${name}-hint` : "", code ? `${name}-error` : ""].filter(Boolean).join(" ") ||
        undefined,
    };

    return (
      <div className="space-y-1.5">
        <label htmlFor={name} className="text-foreground/90 block text-sm font-medium">
          {copy.fields[name]}
        </label>
        {multiline ? (
          <textarea {...control} rows={3} className={textareaClassName} />
        ) : (
          <input {...control} {...props} className={inputClassName} />
        )}
        {hint ? (
          <p id={`${name}-hint`} className="text-muted text-xs">
            {hint}
          </p>
        ) : null}
        <FieldError id={`${name}-error`} message={code ? copy.fieldErrors[code] : null} />
      </div>
    );
  };

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className="border-line/80 bg-surface/40 space-y-5 rounded-2xl border p-5 sm:p-7"
    >
      <input type="hidden" name="locale" value={locale} />
      {target ? (
        <>
          <input type="hidden" name="categoryId" value={target.id} />
          <input type="hidden" name="version" value={target.version} />
        </>
      ) : null}
      {target
        ? field("slug", { hint: copy.hints.slugLocked, disabled: true })
        : field("slug", { hint: copy.hints.slug, autoCapitalize: "none", spellCheck: false })}
      {field("name_fr")}
      {field("description_fr", { multiline: true })}
      {field("name_en")}
      {field("description_en", { multiline: true })}
      {field("sort_order", { hint: copy.hints.sort_order, inputMode: "numeric" })}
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
