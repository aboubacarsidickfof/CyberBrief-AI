"use client";

import { Bookmark, BookmarkCheck } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";

import { ReadingListError } from "@/components/dashboard/reading-list-forms";
import { buttonVariants } from "@/components/ui/button";
import type { Dictionary } from "@/lib/i18n/types";
import { setBookmarkAction } from "@/server/actions/reading-list";

type BookmarkButtonProps = {
  articleId: string;
  saved: boolean;
  /** Présent pour un visiteur non connecté : connexion, puis retour à l'article. */
  loginHref?: string;
  copy: Dictionary["article"]["bookmark"];
  errors: Dictionary["dashboard"]["errors"];
};

export function BookmarkButton({ articleId, saved, loginHref, copy, errors }: BookmarkButtonProps) {
  const [state, action, pending] = useActionState(setBookmarkAction, "idle");
  const className = buttonVariants({
    variant: "secondary",
    size: "sm",
    className: "disabled:opacity-60",
  });

  if (loginHref) {
    return (
      <Link href={loginHref} className={className}>
        <Bookmark className="size-3.5" aria-hidden="true" />
        {copy.signIn}
      </Link>
    );
  }

  const Icon = saved ? BookmarkCheck : Bookmark;

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="articleId" value={articleId} />
      <input type="hidden" name="saved" value={String(!saved)} />
      <button type="submit" disabled={pending} className={className}>
        <Icon className="size-3.5" aria-hidden="true" />
        {saved ? copy.remove : copy.add}
      </button>
      <ReadingListError state={state} errors={errors} />
    </form>
  );
}
