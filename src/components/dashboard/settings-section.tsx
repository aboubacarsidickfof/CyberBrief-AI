import type { ReactNode } from "react";

type SettingsSectionProps = { id: string; title: string; text?: string; children: ReactNode };

export function SettingsSection({ id, title, text, children }: SettingsSectionProps) {
  const titleId = `settings-${id}-title`;

  return (
    <section
      aria-labelledby={titleId}
      className="border-line/80 bg-surface/70 rounded-3xl border p-6 backdrop-blur sm:p-7"
    >
      <h2 id={titleId} className="text-foreground text-base font-semibold">
        {title}
      </h2>
      {text ? <p className="text-muted mt-2 max-w-2xl text-sm leading-relaxed">{text}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}
