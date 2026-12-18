import type { ReactNode } from "react";

type ContentPageHeaderProps = {
  eyebrow: string;
  title: string;
  description?: string;
  children?: ReactNode;
};

/** En-tête commun des pages publiques du centre de contenu. */
export function ContentPageHeader({
  eyebrow,
  title,
  description,
  children,
}: ContentPageHeaderProps) {
  return (
    <header className="max-w-3xl">
      <p className="text-accent-strong flex items-center gap-2.5 font-mono text-xs font-medium tracking-[0.2em] uppercase">
        <span aria-hidden="true" className="bg-accent/70 h-px w-6" />
        {eyebrow}
      </p>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-4xl lg:text-[2.5rem] lg:leading-[1.1]">
        {title}
      </h1>
      {description ? (
        <p className="text-muted mt-4 text-base leading-relaxed sm:text-lg">{description}</p>
      ) : null}
      {children}
    </header>
  );
}
