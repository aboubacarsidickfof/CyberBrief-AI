import { z } from "zod";

import { AI_ANALYSIS_LEVELS } from "@/lib/ai/schemas";
import { locales } from "@/lib/i18n/config";
import type { AiAnalysisLevel } from "@/types/database";

/**
 * Schémas des webhooks d'automatisation n8n (Phase 6).
 *
 * Les charges utiles sont validées strictement (aucun champ inconnu) avant
 * toute écriture. Un corps trop volumineux est refusé en amont par la route
 * (`INGEST_MAX_BODY_BYTES` / `LOG_MAX_BODY_BYTES`).
 */

export const INGEST_MAX_BODY_BYTES = 128 * 1024;
export const LOG_MAX_BODY_BYTES = 32 * 1024;

export const AUTOMATION_SOURCE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CVE_ID_PATTERN = /^CVE-\d{4}-\d{4,}$/;

export const AUTOMATION_KINDS = ["advisory", "news", "vulnerability", "report", "other"] as const;

export type AutomationKind = (typeof AUTOMATION_KINDS)[number];

export const AUTOMATION_LOG_STATUSES = ["running", "success", "partial", "failed"] as const;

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

export const ingestPayloadSchema = z
  .object({
    sourceSlug: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(AUTOMATION_SOURCE_SLUG_PATTERN, "Slug de source invalide"),
    externalId: z.string().trim().min(1).max(300).optional().nullable(),
    url: z
      .string()
      .trim()
      .min(1)
      .max(2048)
      .refine(isSafeHttpsUrl, "URL source HTTPS valide requise"),
    title: z.string().trim().min(1).max(500),
    excerpt: z.string().trim().max(5000).optional().nullable(),
    content: z.string().max(60_000).optional().nullable(),
    publishedAt: z.iso.datetime({ offset: true }).optional().nullable(),
    originalLocale: z.enum(locales),
    kind: z.enum(AUTOMATION_KINDS).default("news"),
    cveIds: z
      .array(z.string().trim().regex(CVE_ID_PATTERN, "Identifiant CVE invalide"))
      .max(10)
      .optional()
      .default([]),
    analysisLevel: z.enum(AI_ANALYSIS_LEVELS).optional(),
  })
  .strict();

export type IngestPayload = z.output<typeof ingestPayloadSchema>;

export const logPayloadSchema = z
  .object({
    runId: z.string().trim().min(1).max(120),
    workflowName: z.string().trim().min(1).max(120),
    step: z.string().trim().max(160).optional().nullable(),
    status: z.enum(AUTOMATION_LOG_STATUSES),
    sourceSlug: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(AUTOMATION_SOURCE_SLUG_PATTERN, "Slug de source invalide")
      .optional()
      .nullable(),
    ingestItemId: z
      .string()
      .regex(UUID_PATTERN, "Identifiant d'élément ingéré invalide")
      .optional()
      .nullable(),
    articleId: z
      .string()
      .regex(UUID_PATTERN, "Identifiant d'article invalide")
      .optional()
      .nullable(),
    message: z.string().trim().max(2000).optional().nullable(),
    errorDetails: z.record(z.string(), z.unknown()).optional().nullable(),
    durationMs: z.number().int().min(0).max(86_400_000).optional().nullable(),
  })
  .strict();

export type LogPayload = z.output<typeof logPayloadSchema>;

/**
 * Niveau d'analyse retenu pour un élément ingéré : explicite s'il est fourni,
 * sinon `technical_analysis` pour les avis/vulnérabilités/rapports et
 * `quick_summary` pour les actualités (l'analyse approfondie reste un choix
 * explicite pour maîtriser les coûts).
 */
export function resolveAnalysisLevel(input: {
  kind: AutomationKind;
  analysisLevel?: AiAnalysisLevel | undefined;
}): AiAnalysisLevel {
  if (input.analysisLevel) {
    return input.analysisLevel;
  }

  return input.kind === "advisory" || input.kind === "vulnerability" || input.kind === "report"
    ? "technical_analysis"
    : "quick_summary";
}
