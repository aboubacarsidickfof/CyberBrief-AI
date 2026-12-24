import type { UserRole } from "@/types/database";

/**
 * Valeurs partagées avec les formulaires. Ce fichier n'importe pas Zod, pour
 * que la validation reste hors du code envoyé au navigateur.
 */

export const ALERT_NAME_MAX_LENGTH = 120;
export const DISPLAY_NAME_MAX_LENGTH = 80;

export const criticalityLevels = ["low", "medium", "high", "critical"] as const;

export const emailFrequencies = ["none", "instant", "daily", "weekly"] as const;
export type EmailFrequency = (typeof emailFrequencies)[number];

export const ASSIGNABLE_ROLES = [
  "free",
  "pro",
  "business",
  "admin",
] as const satisfies readonly UserRole[];
