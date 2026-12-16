import Link from "next/link";
import { locale as getRootLocale } from "next/root-params";

import { buttonVariants } from "@/components/ui/button";
import { defaultLocale, isLocale, localizedPath } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

/** Page 404 localisée, rendue à l'intérieur du layout racine `[locale]`. */
export default async function NotFound() {
  const rawLocale = await getRootLocale();
  const locale = isLocale(rawLocale) ? rawLocale : defaultLocale;
  const dict = getDictionary(locale);

  return (
    <main
      id="main"
      className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-5 py-24 text-center sm:py-32"
    >
      <div aria-hidden="true" className="bg-grid-fade pointer-events-none absolute inset-0" />
      <div className="relative flex max-w-xl flex-col items-center">
        <p className="text-accent-strong font-mono text-xs font-medium tracking-[0.2em]">404</p>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
          {dict.common.notFoundTitle}
        </h1>
        <p className="text-muted mt-4 max-w-md text-base leading-relaxed">
          {dict.common.notFoundText}
        </p>
        <Link href={localizedPath(locale)} className={buttonVariants({ className: "mt-8" })}>
          {dict.common.backHome}
        </Link>
      </div>
    </main>
  );
}
