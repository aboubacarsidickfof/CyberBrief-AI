import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { fillTemplate } from "@/lib/content/format";

type PaginationLabels = {
  previous: string;
  next: string;
  paginationLabel: string;
  pageOf: string;
};

type PaginationProps = {
  page: number;
  totalPages: number;
  labels: PaginationLabels;
  buildHref: (page: number) => string;
};

/** Pagination par liens (aucun JavaScript requis). */
export function Pagination({ page, totalPages, labels, buildHref }: PaginationProps) {
  if (totalPages <= 1) {
    return null;
  }

  const previousHref = page > 1 ? buildHref(page - 1) : null;
  const nextHref = page < totalPages ? buildHref(page + 1) : null;

  return (
    <nav aria-label={labels.paginationLabel} className="mt-10">
      <ul className="flex flex-wrap items-center justify-between gap-3">
        <li>
          {previousHref ? (
            <Link
              href={previousHref}
              rel="prev"
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              {labels.previous}
            </Link>
          ) : (
            <span
              aria-disabled="true"
              className={buttonVariants({
                variant: "secondary",
                size: "sm",
                className: "pointer-events-none opacity-40",
              })}
            >
              {labels.previous}
            </span>
          )}
        </li>
        <li className="text-muted font-mono text-xs tracking-[0.12em] uppercase">
          {fillTemplate(labels.pageOf, { page, total: totalPages })}
        </li>
        <li>
          {nextHref ? (
            <Link
              href={nextHref}
              rel="next"
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              {labels.next}
            </Link>
          ) : (
            <span
              aria-disabled="true"
              className={buttonVariants({
                variant: "secondary",
                size: "sm",
                className: "pointer-events-none opacity-40",
              })}
            >
              {labels.next}
            </span>
          )}
        </li>
      </ul>
    </nav>
  );
}
