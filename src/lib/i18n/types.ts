import type fr from "@/messages/fr.json";

/** Forme canonique d'un dictionnaire d'interface (déduite du français). */
export type Dictionary = typeof fr;

/** Chaînes du domaine authentification. */
export type AuthMessages = Dictionary["auth"];

/** Chaînes du tableau de bord. */
export type DashboardMessages = Dictionary["dashboard"];
