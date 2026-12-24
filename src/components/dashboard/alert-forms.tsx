"use client";

import Link from "next/link";
import { startTransition, useActionState, useId, type FormEvent, type ReactNode } from "react";

import { FormAlert } from "@/components/auth/form-alert";
import { inputClassName } from "@/components/auth/form-styles";
import { CategoryCheckboxes } from "@/components/dashboard/settings-forms";
import { buttonVariants } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import type { Dictionary } from "@/lib/i18n/types";
import { ALERT_NAME_MAX_LENGTH } from "@/lib/validation/alerts";
import { criticalityLevels } from "@/lib/validation/content";
import { emailFrequencies, type EmailFrequency } from "@/lib/validation/emails";
import {
  changeAlertAction,
  changeNotificationsAction,
  saveAlertAction,
  saveEmailFrequencyAction,
  type AlertActionState,
} from "@/server/actions/alerts";
import type { CriticalityLevel } from "@/types/database";

type Copy = Dictionary["dashboard"]["alerts"];
type Errors = Dictionary["dashboard"]["alerts"]["errors"];

function ActionError({ state, errors }: { state: AlertActionState; errors: Errors }) {
  return state === "idle" || state === "ok" ? null : (
    <FormAlert tone="error">{errors[state]}</FormAlert>
  );
}

type AlertFormProps = {
  /** Absent : création. */
  alertId?: string;
  /** Change après chaque enregistrement et recharge les champs. */
  version: string;
  name: string;
  keywords: string[];
  minCriticality: CriticalityLevel | null;
  categories: { id: string; name: string; checked: boolean }[];
  criticalityLabels: Record<CriticalityLevel, string>;
  copy: Copy;
};

/** Envoi sans réinitialiser la saisie en cas d'erreur. */
export function AlertForm({ alertId, version, copy, ...values }: AlertFormProps) {
  const id = useId();
  const [state, dispatch, pending] = useActionState(saveAlertAction, "idle");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!pending) {
      const formData = new FormData(event.currentTarget);
      startTransition(() => dispatch(formData));
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {alertId ? <input type="hidden" name="alertId" value={alertId} /> : null}
      <div key={version} className="space-y-5">
        <Field id={`${id}-name`} label={copy.name}>
          <input
            id={`${id}-name`}
            name="name"
            required
            maxLength={ALERT_NAME_MAX_LENGTH}
            defaultValue={values.name}
            className={inputClassName}
          />
        </Field>
        <p className="text-muted text-sm">{copy.criteriaHint}</p>
        <Field id={`${id}-keywords`} label={copy.keywords} hint={copy.keywordsHint}>
          <input
            id={`${id}-keywords`}
            name="keywords"
            defaultValue={values.keywords.join(", ")}
            aria-describedby={`${id}-keywords-hint`}
            className={inputClassName}
          />
        </Field>
        <Field id={`${id}-criticality`} label={copy.minCriticality}>
          <select
            id={`${id}-criticality`}
            name="minCriticality"
            defaultValue={values.minCriticality ?? ""}
            className={inputClassName}
          >
            <option value="">{copy.anyCriticality}</option>
            {criticalityLevels.map((level) => (
              <option key={level} value={level}>
                {values.criticalityLabels[level]}
              </option>
            ))}
          </select>
        </Field>
        <CategoryCheckboxes legend={copy.categories} categories={values.categories} />
      </div>
      {state === "ok" ? <FormAlert tone="success">{copy.saved}</FormAlert> : null}
      <ActionError state={state} errors={copy.errors} />
      <button
        type="submit"
        disabled={pending}
        className={buttonVariants({ className: "disabled:opacity-60" })}
      >
        {pending ? copy.saving : alertId ? copy.save : copy.create}
      </button>
    </form>
  );
}

type FieldProps = { id: string; label: string; hint?: string; children: ReactNode };

function Field({ id, label, hint, children }: FieldProps) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="text-muted text-xs">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

type AlertChangeFormProps = { alertId: string; name: string; isActive: boolean; copy: Copy };

export function AlertChangeForm({ alertId, name, isActive, copy }: AlertChangeFormProps) {
  const [state, action, pending] = useActionState(changeAlertAction, "idle");

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="alertId" value={alertId} />
      <div className="flex gap-2">
        <button
          type="submit"
          name="intent"
          value={isActive ? "pause" : "resume"}
          disabled={pending}
          aria-label={`${isActive ? copy.pause : copy.resume} : ${name}`}
          className={buttonVariants({ variant: "secondary", className: "disabled:opacity-60" })}
        >
          {isActive ? copy.pause : copy.resume}
        </button>
        <div>
          <ConfirmButton
            intent="delete"
            variant="ghost"
            label={copy.delete}
            title={copy.deleteTitle}
            text={copy.deleteText}
            confirm={copy.delete}
            cancel={copy.cancel}
            pending={pending}
          />
        </div>
      </div>
      <ActionError state={state} errors={copy.errors} />
    </form>
  );
}

type NotificationFormProps = {
  /** Absent : toutes les notifications. */
  notificationId?: string;
  intent: "read" | "read_all" | "remove";
  label: string;
  accessibleLabel?: string;
  errors: Errors;
};

export function NotificationForm({
  notificationId,
  intent,
  label,
  accessibleLabel,
  errors,
}: NotificationFormProps) {
  const [state, action, pending] = useActionState(changeNotificationsAction, "idle");

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="intent" value={intent} />
      {notificationId ? <input type="hidden" name="notificationId" value={notificationId} /> : null}
      <button
        type="submit"
        disabled={pending}
        aria-label={accessibleLabel}
        className={buttonVariants({
          variant: intent === "read_all" ? "secondary" : "ghost",
          size: "sm",
          className: "disabled:opacity-60",
        })}
      >
        {label}
      </button>
      <ActionError state={state} errors={errors} />
    </form>
  );
}

type NotificationLinkProps = {
  notificationId: string;
  isRead: boolean;
  href: string;
  children: ReactNode;
};

/** Ouvrir l'article marque la notification comme lue, sans retarder la page. */
export function NotificationLink({
  notificationId,
  isRead,
  href,
  children,
}: NotificationLinkProps) {
  function markAsRead() {
    const formData = new FormData();
    formData.set("intent", "read");
    formData.set("notificationId", notificationId);
    startTransition(async () => {
      await changeNotificationsAction("idle", formData);
    });
  }

  return (
    <Link
      href={href}
      onClick={isRead ? undefined : markAsRead}
      className="hover:text-accent-strong font-medium text-balance transition-colors"
    >
      {children}
    </Link>
  );
}

type EmailFrequencyFormProps = { frequency: EmailFrequency; copy: Copy };

export function EmailFrequencyForm({ frequency, copy }: EmailFrequencyFormProps) {
  const id = useId();
  const [state, dispatch, pending] = useActionState(saveEmailFrequencyAction, "idle");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!pending) {
      const formData = new FormData(event.currentTarget);
      startTransition(() => dispatch(formData));
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <Field id={id} label={copy.emailFrequency} hint={copy.emailHint}>
        <select
          key={frequency}
          id={id}
          name="frequency"
          defaultValue={frequency}
          aria-describedby={`${id}-hint`}
          className={inputClassName}
        >
          {emailFrequencies.map((value) => (
            <option key={value} value={value}>
              {copy.emailFrequencies[value]}
            </option>
          ))}
        </select>
      </Field>
      {state === "ok" ? <FormAlert tone="success">{copy.emailSaved}</FormAlert> : null}
      <ActionError state={state} errors={copy.errors} />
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
