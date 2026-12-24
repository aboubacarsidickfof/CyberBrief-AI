"use client";

import { buttonVariants } from "@/components/ui/button";

import "./globals.css";

/**
 * Dernier recours, quand la structure même du site échoue. Elle est remplacée
 * en entier : ce fichier fournit son document et reste bilingue.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="fr" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <title>CyberBrief AI</title>
        <main className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
          <h1 className="text-3xl font-semibold tracking-tight">Le site est indisponible</h1>
          <p className="text-muted mt-3 max-w-md leading-relaxed">
            Le problème vient de notre côté. Réessayez dans quelques minutes.
          </p>
          <p lang="en" className="text-muted mt-6 max-w-md text-sm leading-relaxed">
            The site is unavailable. The problem is on our side: try again in a few minutes.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            className={buttonVariants({ className: "mt-8" })}
          >
            Réessayer / Try again
          </button>
        </main>
      </body>
    </html>
  );
}
