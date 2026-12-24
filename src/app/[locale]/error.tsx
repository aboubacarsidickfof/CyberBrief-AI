"use client";

import Link from "next/link";
import { useParams } from "next/navigation";

import { buttonVariants } from "@/components/ui/button";
import { defaultLocale, isLocale, localizedPath } from "@/lib/i18n/config";

/**
 * Une page d'erreur s'exécute dans le navigateur et ne reçoit pas de textes :
 * les importer du dictionnaire enverrait celui-ci en entier à chaque visiteur.
 */
const copy = {
  fr: {
    title: "Cette page n'a pas pu s'afficher",
    text: "Le problème vient de notre côté et il est peut-être passager. Réessayez, ou revenez dans quelques minutes.",
    retry: "Réessayer",
    home: "Retour à l'accueil",
    reference: "Référence",
  },
  en: {
    title: "This page could not be displayed",
    text: "The problem is on our side and may be temporary. Try again, or come back in a few minutes.",
    retry: "Try again",
    home: "Back to home",
    reference: "Reference",
  },
} as const;

type ErrorPageProps = { error: unknown; retry: () => void };

function readDigest(error: unknown): string | null {
  return error instanceof Error && "digest" in error && typeof error.digest === "string"
    ? error.digest
    : null;
}

export default function ErrorPage({ error, retry }: ErrorPageProps) {
  const params = useParams<{ locale?: string }>();
  const locale = params.locale && isLocale(params.locale) ? params.locale : defaultLocale;
  const text = copy[locale];
  const digest = readDigest(error);

  return (
    <main
      id="main"
      className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-5 py-24 text-center sm:py-32"
    >
      <div aria-hidden="true" className="bg-grid-fade pointer-events-none absolute inset-0" />
      <div role="alert" className="relative flex max-w-xl flex-col items-center">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{text.title}</h1>
        <p className="text-muted mt-4 max-w-md text-base leading-relaxed">{text.text}</p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button type="button" onClick={() => retry()} className={buttonVariants()}>
            {text.retry}
          </button>
          <Link href={localizedPath(locale)} className={buttonVariants({ variant: "secondary" })}>
            {text.home}
          </Link>
        </div>
        {digest ? (
          <p className="text-muted mt-8 font-mono text-xs">
            {text.reference} {digest}
          </p>
        ) : null}
      </div>
    </main>
  );
}
