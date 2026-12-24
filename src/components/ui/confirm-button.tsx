"use client";

import { useId, useRef, type ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";

type ConfirmButtonProps = {
  /** Valeur envoyée dans le champ `intent`. */
  intent: string;
  variant: "primary" | "secondary" | "ghost";
  label: string;
  title: string;
  text: string;
  confirm: string;
  cancel: string;
  pending: boolean;
  children?: ReactNode;
};

/** Bouton suivi d'une confirmation dans une boîte de dialogue native. */
export function ConfirmButton({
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
