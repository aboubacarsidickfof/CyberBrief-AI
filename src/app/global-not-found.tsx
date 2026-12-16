import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";

import { LogoMark } from "@/components/brand/logo-mark";
import { buttonVariants } from "@/components/ui/button";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "404 · CyberBrief AI",
  description: "CyberBrief AI — Page introuvable / Page not found.",
  robots: { index: false, follow: false },
};

/**
 * 404 globale pour les URL qui ne correspondent à aucune route.
 *
 * Le layout racine vit sous `app/[locale]` : ce fichier bypass le layout et
 * doit donc fournir le document HTML complet, les styles et les polices.
 * Contenu volontairement bilingue (aucune langue ne peut être déduite ici).
 */
export default function GlobalNotFound() {
  return (
    <html lang="fr" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <main className="relative mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center overflow-hidden px-6 py-24 text-center">
          <div aria-hidden="true" className="bg-grid-fade pointer-events-none absolute inset-0" />

          <div className="relative flex w-full flex-col items-center">
            <span className="text-foreground flex items-center gap-2.5 font-mono text-[0.8rem] font-semibold tracking-[0.18em] uppercase">
              <LogoMark className="size-9" />
              <span className="flex items-center gap-1.5">
                CyberBrief
                <span className="bg-accent-deep inline-flex h-5 items-center rounded-md px-1.5 text-[0.65rem] font-bold tracking-[0.08em] text-white">
                  AI
                </span>
              </span>
            </span>

            <p className="text-accent-strong mt-12 font-mono text-xs font-medium tracking-[0.2em]">
              404
            </p>

            <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
              Page introuvable
            </h1>
            <p className="text-muted mt-3 text-base leading-relaxed">
              La page demandée n&apos;existe pas ou a été déplacée.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link href="/fr" hrefLang="fr" lang="fr" className={buttonVariants()}>
                Retour à l&apos;accueil
              </Link>
              <Link
                href="/en"
                hrefLang="en"
                lang="en"
                className={buttonVariants({ variant: "secondary" })}
              >
                Back to home
              </Link>
            </div>

            <div lang="en" className="border-line mt-14 w-full border-t pt-8">
              <h2 className="text-lg font-medium tracking-tight">Page not found</h2>
              <p className="text-muted mt-2 text-sm leading-relaxed">
                The page you requested does not exist or has been moved.
              </p>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
