import { cn } from "@/lib/utils";

type SectionHeadingProps = {
  id?: string;
  eyebrow: string;
  title: string;
  description?: string;
  align?: "left" | "center";
  className?: string;
};

/** En-tête de section : sur-titre monospace, titre et description optionnelle. */
export function SectionHeading({
  id,
  eyebrow,
  title,
  description,
  align = "left",
  className,
}: SectionHeadingProps) {
  const centered = align === "center";

  return (
    <div
      className={cn(
        "max-w-3xl",
        centered && "mx-auto flex flex-col items-center text-center",
        className,
      )}
    >
      <p className="text-accent-strong flex items-center gap-2.5 font-mono text-xs font-medium tracking-[0.2em] uppercase">
        <span aria-hidden="true" className="bg-accent/70 h-px w-6" />
        {eyebrow}
      </p>
      <h2
        id={id}
        className="mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-4xl lg:text-[2.5rem] lg:leading-[1.1]"
      >
        {title}
      </h2>
      {description ? (
        <p className="text-muted mt-4 text-base leading-relaxed sm:text-lg">{description}</p>
      ) : null}
    </div>
  );
}
