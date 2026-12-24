/** Styles partagés des champs de formulaire (focus, erreur, désactivation). */
export const inputClassName =
  "h-11 w-full rounded-xl border border-line/90 bg-background/60 px-3.5 text-sm text-foreground placeholder:text-muted/60 transition-colors hover:border-line focus:border-accent-strong disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-red-400/70";

export const textareaClassName =
  "min-h-20 w-full rounded-xl border border-line/90 bg-background/60 px-3.5 py-2.5 text-sm leading-relaxed text-foreground resize-y transition-colors hover:border-line focus:border-accent-strong disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-red-400/70";

export const linkClassName =
  "text-accent-strong hover:text-foreground underline-offset-4 transition-colors hover:underline";
