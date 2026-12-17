import "server-only";

import { notFound } from "next/navigation";

import en from "@/messages/en.json";
import fr from "@/messages/fr.json";

import { isLocale, type Locale } from "./config";
import type { Dictionary } from "./types";

export type { Dictionary };

/**
 * Dictionnaires d'interface (chaînes statiques de l'application).
 * Le contenu éditorial (articles, traductions) vit en base de données.
 */
const dictionaries = {
  fr,
  en,
} satisfies Record<Locale, Dictionary>;

/**
 * Retourne le dictionnaire de la langue demandée.
 * Déclenche une 404 pour une langue non supportée.
 */
export function getDictionary(locale: string): Dictionary {
  if (!isLocale(locale)) {
    notFound();
  }

  return dictionaries[locale];
}
