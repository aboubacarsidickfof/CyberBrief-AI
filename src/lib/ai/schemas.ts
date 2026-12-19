import { z } from "zod";

import { locales } from "@/lib/i18n/config";
import type { AiAnalysisLevel } from "@/types/database";

/**
 * Schémas de la couche IA.
 *
 * Les schémas de sortie sont volontairement simples (chaînes, tableaux,
 * énumérations, `null`) : ils sont convertis en JSON Schema strict pour
 * OpenAI Structured Outputs, qui n'accepte ni transformation, ni `regex`, ni
 * format d'URL. Les contrôles plus fins (URL `https:`, CVE réellement citée,
 * texte nettoyé) sont appliqués côté serveur dans `sanitize.ts`.
 */

export const AI_ANALYSIS_LEVELS = [
  "quick_summary",
  "technical_analysis",
  "deep_analysis",
] as const satisfies readonly AiAnalysisLevel[];

export const CATEGORY_SLUGS = [
  "vulnerabilities",
  "ransomware-malware",
  "threat-actors",
  "network",
  "cloud",
  "application",
  "supply-chain",
  "ai",
  "data-privacy",
  "industrial",
  "regulation",
  "incident-response",
] as const;

export const CRITICALITY_LEVELS = ["low", "medium", "high", "critical"] as const;

const outputBaseSchema = z.object({
  title: z.string().min(5).max(300),
  summary: z.string().min(40).max(2500),
  category_slug: z.enum(CATEGORY_SLUGS),
  criticality: z.enum(CRITICALITY_LEVELS),
  technical_analysis: z.string().max(12_000).nullable(),
  deep_analysis: z.string().max(20_000).nullable(),
  potential_impacts: z.array(z.string().min(1).max(500)).max(10),
  affected_audiences: z.array(z.string().min(1).max(300)).max(10),
  defensive_recommendations: z.array(z.string().min(1).max(600)).max(12),
  confirmed_facts: z.array(z.string().min(1).max(600)).max(15),
  hypotheses: z.array(z.string().min(1).max(600)).max(10),
  unknowns: z.array(z.string().min(1).max(600)).max(10),
  glossary: z
    .array(
      z.object({
        term: z.string().min(1).max(160),
        definition: z.string().min(1).max(1000),
      }),
    )
    .max(12),
  references: z
    .array(
      z.object({
        label: z.string().min(1).max(300),
        url: z.string().min(8).max(2048),
      }),
    )
    .max(8),
  cve_ids: z.array(z.string().min(9).max(32)).max(10),
});

/** Forme générique (tous niveaux confondus), utile pour les types et les tests. */
export const analysisOutputSchema = outputBaseSchema;

export type AnalysisOutput = z.infer<typeof analysisOutputSchema>;

export const analysisOutputSchemas = {
  quick_summary: outputBaseSchema.extend({
    technical_analysis: z.null(),
    deep_analysis: z.null(),
  }),
  technical_analysis: outputBaseSchema.extend({
    technical_analysis: z.string().min(200).max(12_000),
    deep_analysis: z.null(),
  }),
  deep_analysis: outputBaseSchema.extend({
    technical_analysis: z.string().min(200).max(12_000),
    deep_analysis: z.string().min(400).max(20_000),
  }),
} as const satisfies Record<AiAnalysisLevel, z.ZodType>;

export function outputSchemaForLevel(level: AiAnalysisLevel): z.ZodType {
  return analysisOutputSchemas[level];
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isSafeHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);

    return (
      url.protocol === "https:" &&
      url.hostname.length > 0 &&
      url.username === "" &&
      url.password === ""
    );
  } catch {
    return false;
  }
}

/**
 * Entrée d'une analyse : un contenu source déjà extrait et normalisé par
 * l'ingestion (Phase 6) ou un script administrateur.
 */
export const analyzeSourceInputSchema = z.object({
  sourceUrl: z
    .string()
    .trim()
    .min(1)
    .max(2048)
    .refine(isSafeHttpsUrl, "URL source HTTPS valide requise"),
  sourceId: z.string().regex(UUID_PATTERN, "Identifiant de source invalide").optional().nullable(),
  sourceName: z.string().trim().max(200).optional().nullable(),
  externalId: z.string().trim().max(300).optional().nullable(),
  ingestItemId: z
    .string()
    .regex(UUID_PATTERN, "Identifiant d'élément ingéré invalide")
    .optional()
    .nullable(),
  originalLocale: z.enum(locales),
  originalTitle: z.string().trim().min(1).max(500),
  originalSummary: z.string().trim().max(5000).optional().nullable(),
  originalContent: z.string().max(60_000).optional().nullable(),
  publishedAt: z.iso.datetime().optional().nullable(),
  level: z.enum(AI_ANALYSIS_LEVELS),
});

export type AnalyzeSourceInput = z.infer<typeof analyzeSourceInputSchema>;
