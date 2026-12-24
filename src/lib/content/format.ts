import type { Locale } from "@/lib/i18n/config";

/** Remplace les jetons `{clé}` d'un gabarit de message par leurs valeurs. */
export function fillTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match,
  );
}

/**
 * Formate une date ISO en date lisible (français ou anglais), en UTC pour un
 * rendu identique quel que soit le fuseau du serveur.
 */
export function formatContentDate(value: string | null | undefined, locale: Locale): string | null {
  if (!value) {
    return null;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/** Date et heure courtes, en UTC (journaux d'administration). */
export function formatContentDateTime(value: string, locale: Locale): string {
  const formatted = new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(value));

  return `${formatted} UTC`;
}

/** Nom lisible d'une langue à partir de son code (repli : code en majuscules). */
export function contentLanguageLabel(code: string, labels: Record<string, string>): string {
  return labels[code] ?? code.toUpperCase();
}
