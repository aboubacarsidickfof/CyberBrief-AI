import { z } from "zod";

import { emailFrequencies, type EmailFrequency } from "./constants";

/** Réglage des e-mails d'alerte, un par compte. */
export type { EmailFrequency };

/** Envois dont on peut se désinscrire séparément. */
export type EmailList = "alerts" | "newsletter";

export function parseEmailList(value: unknown): EmailList {
  return value === "newsletter" ? "newsletter" : "alerts";
}

const frequencySchema = z.enum(emailFrequencies);
const tokenSchema = z.uuid();

export function parseEmailFrequency(formData: FormData): EmailFrequency | null {
  return frequencySchema.safeParse(formData.get("frequency")).data ?? null;
}

/** Jeton du lien de désinscription, vérifié avant tout accès à la base. */
export function parseUnsubscribeToken(value: unknown): string | null {
  return tokenSchema.safeParse(value).data ?? null;
}
