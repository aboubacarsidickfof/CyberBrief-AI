import Link from "next/link";

import { cn } from "@/lib/utils";

type TabNavProps = {
  label: string;
  tabs: readonly { href: string; label: string; current: boolean }[];
};

/** Onglets de section : de simples liens, passant à la ligne sur petit écran. */
export function TabNav({ label, tabs }: TabNavProps) {
  return (
    <nav aria-label={label} className="border-line/80 mt-8 border-b">
      <ul className="flex flex-wrap gap-x-6">
        {tabs.map((tab) => (
          <li key={tab.href}>
            <Link
              href={tab.href}
              aria-current={tab.current ? "page" : undefined}
              className={cn(
                "block border-b-2 py-3 text-sm font-medium transition-colors",
                tab.current
                  ? "border-accent text-foreground"
                  : "text-muted hover:text-foreground border-transparent",
              )}
            >
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
