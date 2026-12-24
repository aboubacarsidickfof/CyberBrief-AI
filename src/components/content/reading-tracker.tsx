"use client";

import { startTransition, useEffect } from "react";

import { recordReadingAction } from "@/server/actions/reading-list";

const READING_SECONDS = 10;

/**
 * Signale la lecture après 10 secondes d'affichage, onglet visible. Revenir
 * sur l'article relance le décompte, donc met la date de lecture à jour.
 */
export function ReadingTracker({ articleId }: { articleId: string }) {
  useEffect(() => {
    let seconds = 0;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") {
        return;
      }

      seconds += 1;

      if (seconds >= READING_SECONDS) {
        window.clearInterval(timer);
        // Un échec est journalisé côté serveur ; il ne gêne pas la lecture.
        startTransition(() => recordReadingAction(articleId).catch(() => undefined));
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [articleId]);

  return null;
}
