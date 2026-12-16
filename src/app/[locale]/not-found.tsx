import Link from "next/link";
import { locale as getRootLocale } from "next/root-params";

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
      className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center"
    >
      <p className="text-accent-strong font-mono text-sm tracking-[0.2em]">404</p>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
        {dict.common.notFoundTitle}
      </h1>
      <p className="text-muted mt-4 max-w-md text-base leading-relaxed">
        {dict.common.notFoundText}
      </p>
      <Link
        href={localizedPath(locale)}
        className="bg-accent hover:bg-accent-strong hover:text-background mt-8 inline-flex items-center rounded-full px-5 py-2.5 text-sm font-medium text-white transition-colors"
      >
        {dict.common.backHome}
      </Link>
    </main>
  );
}
