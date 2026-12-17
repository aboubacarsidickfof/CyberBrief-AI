"use client";

import { LoaderCircle } from "lucide-react";
import { useFormStatus } from "react-dom";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type SubmitButtonProps = {
  label: string;
  pendingLabel: string;
  disabled?: boolean;
};

/** Bouton de soumission avec état de chargement accessible. */
export function SubmitButton({ label, pendingLabel, disabled = false }: SubmitButtonProps) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending || disabled}
      aria-disabled={pending || disabled}
      className={cn(
        buttonVariants({ size: "lg", className: "w-full" }),
        "disabled:cursor-not-allowed disabled:opacity-60",
      )}
    >
      {pending ? (
        <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" />
      ) : null}
      <span>{pending ? pendingLabel : label}</span>
    </button>
  );
}
