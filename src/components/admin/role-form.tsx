"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";

import { ConfirmButton } from "@/components/admin/confirm-button";
import { FormAlert } from "@/components/auth/form-alert";
import { inputClassName } from "@/components/auth/form-styles";
import { fillTemplate } from "@/lib/content/format";
import type { Dictionary } from "@/lib/i18n/types";
import { ASSIGNABLE_ROLES } from "@/lib/validation/admin-users";
import { changeRoleAction } from "@/server/actions/admin-users";
import type { UserRole } from "@/types/database";

type RoleFormProps = {
  userId: string;
  version: string;
  role: UserRole;
  copy: Dictionary["admin"]["users"];
  roles: Dictionary["auth"]["roles"];
};

export function RoleForm({ userId, version, role, copy, roles }: RoleFormProps) {
  const [state, dispatch, pending] = useActionState(changeRoleAction, { status: "idle" });
  const [selected, setSelected] = useState(role);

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
    <form onSubmit={handleSubmit} className="space-y-4">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="version" value={version} />
      <select
        name="role"
        aria-label={copy.role}
        value={selected}
        onChange={(event) => setSelected(event.target.value as UserRole)}
        className={inputClassName}
      >
        {ASSIGNABLE_ROLES.map((entry) => (
          <option key={entry} value={entry}>
            {roles[entry]}
          </option>
        ))}
      </select>
      <p className="text-muted text-xs">
        {copy.roleHints[selected as keyof typeof copy.roleHints]}
      </p>
      {state.status === "success" ? <FormAlert tone="success">{copy.saved}</FormAlert> : null}
      {state.status === "error" ? (
        <FormAlert tone="error">{copy.errors[state.code]}</FormAlert>
      ) : null}
      <ConfirmButton
        intent="role"
        variant="primary"
        label={pending ? copy.pending : copy.change}
        title={copy.confirmTitle}
        text={fillTemplate(copy.confirmText, { from: roles[role], to: roles[selected] })}
        confirm={copy.confirm}
        cancel={copy.cancel}
        pending={pending || selected === role}
      />
    </form>
  );
}
