"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";

import { inputClassName } from "@/components/auth/form-styles";
import { cn } from "@/lib/utils";

type PasswordInputProps = {
  id: string;
  name: string;
  autoComplete: "current-password" | "new-password";
  describedBy?: string;
  invalid?: boolean;
  disabled?: boolean;
  defaultValue?: string;
  showLabel: string;
  hideLabel: string;
};

/** Champ mot de passe avec bouton d'affichage/masquage accessible. */
export function PasswordInput({
  id,
  name,
  autoComplete,
  describedBy,
  invalid = false,
  disabled = false,
  defaultValue,
  showLabel,
  hideLabel,
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const label = visible ? hideLabel : showLabel;

  return (
    <div className="relative">
      <input
        id={id}
        name={name}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        required
        maxLength={256}
        disabled={disabled}
        defaultValue={defaultValue}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={cn(inputClassName, "pr-12")}
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        aria-label={label}
        aria-pressed={visible}
        aria-controls={id}
        disabled={disabled}
        className="text-muted hover:text-foreground hover:bg-surface-elevated absolute top-1/2 right-1.5 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-60"
      >
        {visible ? (
          <EyeOff className="size-4" aria-hidden="true" />
        ) : (
          <Eye className="size-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
