"use client";

import { startTransition, useActionState, useId, type FormEvent, type ReactNode } from "react";

import { FormAlert } from "@/components/auth/form-alert";
import { inputClassName } from "@/components/auth/form-styles";
import { PasswordInput } from "@/components/auth/password-input";
import { buttonVariants } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { localeLabels, locales, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { DISPLAY_NAME_MAX_LENGTH } from "@/lib/validation/constants";
import {
  deleteAccountAction,
  saveCategoriesAction,
  saveProfileAction,
  type AccountActionState,
} from "@/server/actions/account";

type Copy = Dictionary["dashboard"]["settings"];

export function AccountActionAlert({ state, copy }: { state: AccountActionState; copy: Copy }) {
  if (state === "idle") {
    return null;
  }

  return state === "ok" ? (
    <FormAlert tone="success">{copy.saved}</FormAlert>
  ) : (
    <FormAlert tone="error">{copy.errors[state]}</FormAlert>
  );
}

type SettingsFormProps = {
  action: (state: AccountActionState, formData: FormData) => Promise<AccountActionState>;
  copy: Copy;
  children: ReactNode;
};

/** Envoi sans réinitialiser la saisie en cas d'erreur. */
function SettingsForm({ action, copy, children }: SettingsFormProps) {
  const [state, dispatch, pending] = useActionState(action, "idle");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!pending) {
      const formData = new FormData(event.currentTarget);
      startTransition(() => dispatch(formData));
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {children}
      <AccountActionAlert state={state} copy={copy} />
      <button
        type="submit"
        disabled={pending}
        className={buttonVariants({ className: "disabled:opacity-60" })}
      >
        {pending ? copy.saving : copy.save}
      </button>
    </form>
  );
}

type ProfileFormProps = { displayName: string | null; locale: Locale; copy: Copy };

export function ProfileForm({ displayName, locale, copy }: ProfileFormProps) {
  const id = useId();

  return (
    <SettingsForm action={saveProfileAction} copy={copy}>
      <div className="space-y-2">
        <label htmlFor={`${id}-name`} className="text-sm font-medium">
          {copy.displayName}
        </label>
        <input
          id={`${id}-name`}
          name="displayName"
          autoComplete="nickname"
          maxLength={DISPLAY_NAME_MAX_LENGTH}
          defaultValue={displayName ?? ""}
          aria-describedby={`${id}-name-hint`}
          className={inputClassName}
        />
        <p id={`${id}-name-hint`} className="text-muted text-xs">
          {copy.displayNameHint}
        </p>
      </div>
      <div className="space-y-2">
        <label htmlFor={`${id}-locale`} className="text-sm font-medium">
          {copy.locale}
        </label>
        <select
          id={`${id}-locale`}
          name="locale"
          defaultValue={locale}
          aria-describedby={`${id}-locale-hint`}
          className={inputClassName}
        >
          {locales.map((entry) => (
            <option key={entry} value={entry}>
              {localeLabels[entry]}
            </option>
          ))}
        </select>
        <p id={`${id}-locale-hint`} className="text-muted text-xs">
          {copy.localeHint}
        </p>
      </div>
    </SettingsForm>
  );
}

type CategoryCheckboxesProps = {
  legend: string;
  hideLegend?: boolean;
  categories: { id: string; name: string; checked: boolean }[];
};

export function CategoryCheckboxes({ legend, hideLegend, categories }: CategoryCheckboxesProps) {
  return (
    <fieldset>
      <legend className={hideLegend ? "sr-only" : "mb-2 text-sm font-medium"}>{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {categories.map((category) => (
          <label
            key={category.id}
            className="border-line/70 bg-background/40 hover:border-line flex items-center gap-3 rounded-xl border px-3.5 py-3 text-sm transition-colors"
          >
            <input
              // Une catégorie cochée ou retirée ailleurs remet la case à jour.
              key={String(category.checked)}
              type="checkbox"
              name="categoryIds"
              value={category.id}
              defaultChecked={category.checked}
              className="accent-accent size-4 shrink-0"
            />
            {category.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type CategoriesFormProps = { categories: CategoryCheckboxesProps["categories"]; copy: Copy };

export function CategoriesForm({ categories, copy }: CategoriesFormProps) {
  return (
    <SettingsForm action={saveCategoriesAction} copy={copy}>
      <CategoryCheckboxes legend={copy.categoriesTitle} hideLegend categories={categories} />
    </SettingsForm>
  );
}

type DeleteAccountFormProps = {
  locale: Locale;
  copy: Copy;
  passwordCopy: Pick<Dictionary["auth"]["common"], "showPassword" | "hidePassword">;
};

/** La boîte de dialogue reste ouverte en cas de refus, avec le motif. */
export function DeleteAccountForm({ locale, copy, passwordCopy }: DeleteAccountFormProps) {
  const id = useId();
  const [state, action, pending] = useActionState(deleteAccountAction, "idle");

  return (
    <form action={action} className="sm:w-fit">
      <input type="hidden" name="locale" value={locale} />
      <ConfirmButton
        intent="delete"
        variant="secondary"
        label={pending ? copy.deleting : copy.delete}
        title={copy.deleteConfirmTitle}
        text={copy.deleteConfirmText}
        confirm={copy.deleteConfirm}
        cancel={copy.cancel}
        pending={pending}
      >
        <div className="space-y-2 pt-2">
          <label htmlFor={`${id}-password`} className="text-sm font-medium">
            {copy.password}
          </label>
          <PasswordInput
            id={`${id}-password`}
            name="password"
            autoComplete="current-password"
            showLabel={passwordCopy.showPassword}
            hideLabel={passwordCopy.hidePassword}
          />
        </div>
        <AccountActionAlert state={state} copy={copy} />
      </ConfirmButton>
    </form>
  );
}
