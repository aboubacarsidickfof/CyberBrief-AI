import { z } from "zod";

/** Réglage des e-mails d'alerte, un par compte. */
export const emailFrequencies = ["none", "instant", "daily", "weekly"] as const;
export type EmailFrequency = (typeof emailFrequencies)[number];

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
