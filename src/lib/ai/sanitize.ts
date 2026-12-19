import { safeHttpsUrl, toGlossary, toLinkList, toStringList } from "@/lib/content/structure";
import type { LinkItem } from "@/lib/content/structure";
import type { AiAnalysisLevel } from "@/types/database";

import type { AnalysisOutput } from "./schemas";
import { CATEGORY_SLUGS, CRITICALITY_LEVELS } from "./schemas";

/**
 * Nettoyage et validation défensive de la sortie du modèle.
 *
 * Le JSON Schema garantit la forme ; ce module garantit le fond :
 * - texte débarrassé des caractères de contrôle et borné ;
 * - listes dédupliquées et plafonnées ;
 * - références limitées à l'URL source et aux URL https:// réellement
 *   présentes dans le contenu fourni ;
 * - identifiants CVE conservés uniquement s'ils sont cités dans la source ;
 * - champs d'analyse approfondie forcés à null hors du niveau demandé.
 */

export type SanitizeContext = {
  sourceUrl: string;
  rawText: string;
  fallbackTitle: string;
  level: AiAnalysisLevel;
};

export type SanitizedAnalysis = {
  output: AnalysisOutput;
  references: LinkItem[];
  cveIds: string[];
  droppedReferences: number;
  droppedCveIds: string[];
};

const CVE_PATTERN = /^CVE-\d{4}-\d{4,}$/;
const MAX_TEXT_LENGTH = 20_000;

export function stripControlChars(value: string): string {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
}

export function cleanText(value: string, maxLength = MAX_TEXT_LENGTH): string {
  const cleaned = stripControlChars(value)
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return cleaned.slice(0, maxLength);
}

function cleanOptionalText(value: string | null, maxLength: number): string | null {
  if (value === null) {
    return null;
  }

  const cleaned = cleanText(value, maxLength);

  return cleaned.length > 0 ? cleaned : null;
}

/** Extrait les URL https:// présentes dans un texte (sans ponctuation finale). */
export function extractHttpsUrls(value: string): string[] {
  const matches = value.match(/https:\/\/[^\s<>"'`)\]]+/gi) ?? [];
  const urls = new Set<string>();

  for (const match of matches) {
    const candidate = match.replace(/[.,;:!?]+$/g, "");
    const safe = safeHttpsUrl(candidate);

    if (safe) {
      urls.add(safe);
    }
  }

  return [...urls];
}

function keepCveIds(
  values: readonly string[],
  rawText: string,
): {
  cveIds: string[];
  dropped: string[];
} {
  const rawLower = rawText.toLowerCase();
  const seen = new Set<string>();
  const cveIds: string[] = [];
  const dropped: string[] = [];

  for (const value of values) {
    const candidate = value.trim().toUpperCase();

    if (!CVE_PATTERN.test(candidate)) {
      dropped.push(candidate.slice(0, 32));
      continue;
    }

    if (!rawLower.includes(candidate.toLowerCase())) {
      dropped.push(candidate);
      continue;
    }

    if (seen.has(candidate)) {
      continue;
    }

    seen.add(candidate);
    cveIds.push(candidate);
  }

  return { cveIds, dropped };
}

export function sanitizeAnalysisOutput(
  output: AnalysisOutput,
  context: SanitizeContext,
): SanitizedAnalysis {
  const sourceUrl = safeHttpsUrl(context.sourceUrl);
  const allowedUrls = new Set<string>();

  if (sourceUrl) {
    allowedUrls.add(sourceUrl);
  }

  for (const url of extractHttpsUrls(context.rawText)) {
    allowedUrls.add(url);
  }

  const allReferences = toLinkList(output.references, 8);
  const references = allReferences.filter((reference) => allowedUrls.has(reference.url));
  const droppedReferences = allReferences.length - references.length;

  const { cveIds, dropped: droppedCveIds } = keepCveIds(output.cve_ids, context.rawText);

  const categorySlug = (CATEGORY_SLUGS as readonly string[]).includes(output.category_slug)
    ? output.category_slug
    : null;
  const criticality = (CRITICALITY_LEVELS as readonly string[]).includes(output.criticality)
    ? output.criticality
    : "medium";

  const title = cleanText(output.title, 300) || cleanText(context.fallbackTitle, 300);
  const summary = cleanText(output.summary, 2500);
  const technicalAnalysis =
    context.level === "quick_summary" ? null : cleanOptionalText(output.technical_analysis, 12_000);
  const deepAnalysis =
    context.level === "deep_analysis" ? cleanOptionalText(output.deep_analysis, 20_000) : null;

  const glossary = toGlossary(output.glossary, 12).map((entry) => ({
    term: entry.term,
    definition: entry.definition,
  }));

  return {
    output: {
      title,
      summary,
      category_slug: categorySlug ?? "vulnerabilities",
      criticality,
      technical_analysis: technicalAnalysis,
      deep_analysis: deepAnalysis,
      potential_impacts: toStringList(output.potential_impacts, 10),
      affected_audiences: toStringList(output.affected_audiences, 10),
      defensive_recommendations: toStringList(output.defensive_recommendations, 12),
      confirmed_facts: toStringList(output.confirmed_facts, 15),
      hypotheses: toStringList(output.hypotheses, 10),
      unknowns: toStringList(output.unknowns, 10),
      glossary,
      references,
      cve_ids: cveIds,
    },
    references,
    cveIds,
    droppedReferences,
    droppedCveIds,
  };
}

/** Message d'erreur exploitable, sans secret ni URL signée. */
export function sanitizeErrorMessage(error: unknown, apiKey?: string | null): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "Erreur inconnue de la couche IA.";

  let message = stripControlChars(raw)
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, "[clé masquée]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [masqué]")
    .replace(/https?:\/\/[^\s]*[?&](?:key|token|signature)=[^\s&]+/gi, "[URL signée masquée]")
    .trim();

  if (apiKey && apiKey.length >= 8) {
    message = message.split(apiKey).join("[clé masquée]");
  }

  return message.slice(0, 500) || "Erreur inconnue de la couche IA.";
}
