import { cn } from "@/lib/utils";

type LogoMarkProps = {
  className?: string;
};

/**
 * Symbole de marque CyberBrief AI : crochets de code encadrant un brief.
 * Même géométrie que l'icône de l'application (`src/app/icon.png`) et le favicon.
 * Décoratif : le nom accessible est porté par le composant parent.
 */
export function LogoMark({ className }: LogoMarkProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      className={cn("shrink-0", className)}
    >
      <rect
        x="1.5"
        y="1.5"
        width="61"
        height="61"
        rx="14"
        fill="#091120"
        stroke="#1a2a4a"
        strokeWidth="3"
      />
      <path
        d="M26 17H19V47H26"
        fill="none"
        stroke="#2f6bff"
        strokeWidth="5.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M38 17H45V47H38"
        fill="none"
        stroke="#2f6bff"
        strokeWidth="5.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M27 26H37M27 32H37M27 38H33"
        fill="none"
        stroke="#eef3ff"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
