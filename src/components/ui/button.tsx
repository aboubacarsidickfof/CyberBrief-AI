import { cn } from "@/lib/utils";

type ButtonVariant = "primary" | "secondary" | "ghost";
type ButtonSize = "sm" | "md" | "lg";

type ButtonVariantsOptions = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
};

const baseClasses =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium transition-all duration-200";

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-accent-deep text-white shadow-[0_12px_32px_-12px_rgba(47,107,255,0.75)] hover:bg-accent-strong hover:text-background",
  secondary:
    "border-line/90 bg-surface/60 text-foreground hover:border-accent/50 hover:bg-surface-elevated border backdrop-blur",
  ghost: "text-muted hover:bg-surface/70 hover:text-foreground",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "h-9 px-4 text-xs",
  md: "h-11 px-5 text-sm",
  lg: "h-12 px-6 text-[0.9375rem]",
};

/**
 * Classes de bouton partagées par les liens et les boutons.
 * Les primitives gardent un rendu identique quel que soit l'élément porteur.
 */
export function buttonVariants({
  variant = "primary",
  size = "md",
  className,
}: ButtonVariantsOptions = {}) {
  return cn(baseClasses, variantClasses[variant], sizeClasses[size], className);
}
