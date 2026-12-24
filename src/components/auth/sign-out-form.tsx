import { LogOut } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { signOutAction } from "@/lib/auth/actions";
import type { Locale } from "@/lib/i18n/config";

type SignOutFormProps = {
  locale: Locale;
  label: string;
  variant?: "header" | "mobile" | "page";
};

/** Formulaire de déconnexion (Server Action, protection CSRF native Next.js). */
export function SignOutForm({ locale, label, variant = "header" }: SignOutFormProps) {
  const buttonClassName =
    variant === "header"
      ? buttonVariants({ variant: "ghost", size: "sm", className: "px-2.5" })
      : variant === "mobile"
        ? buttonVariants({ variant: "secondary", size: "md", className: "w-full" })
        : buttonVariants({ variant: "secondary", size: "md" });

  return (
    <form action={signOutAction} className={variant === "mobile" ? "w-full" : "inline-flex"}>
      <input type="hidden" name="locale" value={locale} />
      <button
        type="submit"
        title={variant === "header" ? label : undefined}
        className={buttonClassName}
      >
        <LogOut className="size-4" aria-hidden="true" />
        {/* L'en-tête manque de place : icône seule, libellé lu et en infobulle. */}
        <span className={variant === "header" ? "sr-only" : undefined}>{label}</span>
      </button>
    </form>
  );
}
