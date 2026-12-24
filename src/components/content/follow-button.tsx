"use client";

import { Check, Plus } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";

import { FormAlert } from "@/components/auth/form-alert";
import { buttonVariants } from "@/components/ui/button";
import type { Dictionary } from "@/lib/i18n/types";
import { followCategoryAction } from "@/server/actions/account";

type FollowButtonProps = {
  categoryId: string;
  followed: boolean;
  /** Présent pour un visiteur non connecté : connexion, puis retour à la catégorie. */
  loginHref?: string;
  copy: Dictionary["categories"]["follow"];
  errors: Dictionary["dashboard"]["settings"]["errors"];
};

export function FollowButton({ categoryId, followed, loginHref, copy, errors }: FollowButtonProps) {
  const [state, action, pending] = useActionState(followCategoryAction, "idle");
  const className = buttonVariants({
    variant: "secondary",
    size: "sm",
    className: "disabled:opacity-60",
  });

  if (loginHref) {
    return (
      <Link href={loginHref} className={className}>
        <Plus className="size-3.5" aria-hidden="true" />
        {copy.signIn}
      </Link>
    );
  }

  const Icon = followed ? Check : Plus;

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="categoryId" value={categoryId} />
      <input type="hidden" name="followed" value={String(!followed)} />
      <button type="submit" disabled={pending} className={className}>
        <Icon className="size-3.5" aria-hidden="true" />
        {followed ? copy.remove : copy.add}
      </button>
      {state === "idle" || state === "ok" ? null : (
        <FormAlert tone="error">{errors[state]}</FormAlert>
      )}
    </form>
  );
}
