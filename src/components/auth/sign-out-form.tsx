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
      ? buttonVariants({ variant: "ghost", size: "sm" })
      : variant === "mobile"
        ? buttonVariants({ variant: "secondary", size: "md", className: "w-full" })
        : buttonVariants({ variant: "secondary", size: "md" });

  return (
    <form action={signOutAction} className={variant === "mobile" ? "w-full" : "inline-flex"}>
      <input type="hidden" name="locale" value={locale} />
      <button type="submit" className={buttonClassName}>
        <LogOut className="size-4" aria-hidden="true" />
        <span>{label}</span>
      </button>
    </form>
  );
}
