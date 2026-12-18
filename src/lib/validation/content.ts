import { z } from "zod";

import { locales } from "@/lib/i18n/config";
import type { CriticalityLevel, CveSeverity } from "@/types/database";

/**
 * Validation des paramètres du centre de contenu (pages et API JSON).
 *
 * - Les paramètres d'URL des pages sont lus de façon tolérante : une valeur
 *   invalide est ignorée (valeur par défaut) plutôt que de provoquer une erreur.
 * - Les paramètres de l'API sont validés strictement par Zod (400 sinon).
 */

export const CONTENT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const CVE_ID_PATTERN = /^CVE-\d{4}-\d{4,}$/;

export const NEWS_PAGE_SIZE = 9;
export const VULNERABILITIES_PAGE_SIZE = 12;
export const API_DEFAULT_PAGE_SIZE = 20;
export const API_MAX_PAGE_SIZE = 50;
export const SEARCH_QUERY_MAX_LENGTH = 120;
export const PRODUCT_QUERY_MAX_LENGTH = 80;
export const MAX_PAGE_NUMBER = 10000;

export const criticalityLevels = ["low", "medium", "high", "critical"] as const;
export const cveSeverities = ["none", "low", "medium", "high", "critical"] as const;
export const articleSorts = ["recent", "oldest"] as const;

export type ArticleSort = (typeof articleSorts)[number];

export type SearchParamValue = string | string[] | undefined;
export type SearchParamsRecord = Record<string, SearchParamValue>;

export function isValidContentSlug(value: string): boolean {
  return CONTENT_SLUG_PATTERN.test(value);
}

/** Normalise un identifiant CVE (majuscules) ou retourne `null` s'il est invalide. */
export function normalizeCveId(value: string): string | null {
  const normalized = value.trim().toUpperCase();
  return CVE_ID_PATTERN.test(normalized) ? normalized : null;
}

export function isCriticalityLevel(value: string): value is CriticalityLevel {
  return (criticalityLevels as readonly string[]).includes(value);
}

export function isCveSeverity(value: string): value is CveSeverity {
  return (cveSeverities as readonly string[]).includes(value);
}

function firstParam(value: SearchParamValue): string | undefined {
  if (typeof value === "string") {
    return value;
  }

  if (Array.isArray(value)) {
    return value.find((entry): entry is string => typeof entry === "string");
  }

  return undefined;
}

/**
 * Nettoie une requête de recherche : retire les caractères de contrôle,
 * compacte les espaces et plafonne la longueur. Retourne `undefined` si vide.
 */
export function sanitizeSearchQuery(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const cleaned = value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) {
    return undefined;
  }

  return cleaned.slice(0, SEARCH_QUERY_MAX_LENGTH);
}

/** Nettoie un filtre produit (texte libre) : caractères de contrôle retirés, longueur bornée. */
export function sanitizeProductQuery(value: unknown): string | undefined {
  const cleaned = sanitizeSearchQuery(value)?.slice(0, PRODUCT_QUERY_MAX_LENGTH).trim();
  return cleaned ? cleaned : undefined;
}

export function parsePageNumber(value: unknown): number {
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value < 1) {
      return 1;
    }

    return Math.min(value, MAX_PAGE_NUMBER);
  }

  if (typeof value !== "string" || !/^\d{1,5}$/.test(value.trim())) {
    return 1;
  }

  const parsed = Number.parseInt(value, 10);

  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    return 1;
  }

  return Math.min(parsed, MAX_PAGE_NUMBER);
}

export type NewsFilters = {
  q?: string;
  category?: string;
  criticality?: CriticalityLevel;
  page: number;
};

/** Filtres de la liste d'actualités lus depuis les paramètres d'URL (tolérant). */
export function parseNewsFilters(params: SearchParamsRecord): NewsFilters {
  const q = sanitizeSearchQuery(firstParam(params.q));
  const rawCategory = firstParam(params.category)?.trim();
  const rawCriticality = firstParam(params.criticality)?.trim();

  return {
    ...(q ? { q } : {}),
    ...(rawCategory && isValidContentSlug(rawCategory) ? { category: rawCategory } : {}),
    ...(rawCriticality && isCriticalityLevel(rawCriticality)
      ? { criticality: rawCriticality }
      : {}),
    page: parsePageNumber(firstParam(params.page)),
  };
}

export type VulnerabilityFilters = {
  severity?: CveSeverity;
  exploited?: boolean;
  product?: string;
  page: number;
};

/** Filtres de la liste de vulnérabilités lus depuis les paramètres d'URL (tolérant). */
export function parseVulnerabilityFilters(params: SearchParamsRecord): VulnerabilityFilters {
  const rawSeverity = firstParam(params.severity)?.trim();
  const rawExploited = firstParam(params.exploited)?.trim();
  const product = sanitizeProductQuery(firstParam(params.product));

  return {
    ...(rawSeverity && isCveSeverity(rawSeverity) ? { severity: rawSeverity } : {}),
    ...(rawExploited === "true"
      ? { exploited: true }
      : rawExploited === "false"
        ? { exploited: false }
        : {}),
    ...(product ? { product } : {}),
    page: parsePageNumber(firstParam(params.page)),
  };
}

// -----------------------------------------------------------------------------
// API JSON — schémas stricts
// -----------------------------------------------------------------------------

function optionalParam<T extends z.ZodType>(schema: T) {
  return z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    schema.optional(),
  );
}

const apiDateField = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);

const apiPageField = z
  .string()
  .regex(/^[1-9]\d{0,4}$/, "invalid_page")
  .transform((value) => Number(value))
  .pipe(z.number().int().min(1).max(MAX_PAGE_NUMBER));

const apiLimitField = z
  .string()
  .regex(/^[1-9]\d{0,2}$/, "invalid_limit")
  .transform((value) => Number(value))
  .pipe(z.number().int().min(1).max(API_MAX_PAGE_SIZE));

function normalizeApiDate(
  value: string | undefined,
  boundary: "start" | "end",
): string | undefined {
  if (!value) {
    return undefined;
  }

  // Date seule : début ou fin de journée UTC selon la borne.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(`${value}T00:00:00.000Z`);

    if (Number.isNaN(date.getTime())) {
      return undefined;
    }

    if (boundary === "end") {
      date.setUTCHours(23, 59, 59, 999);
    }

    return date.toISOString();
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function isValidDateRange(from?: string, to?: string): boolean {
  return !from || !to || from <= to;
}

export const articleListQuerySchema = z
  .object({
    locale: optionalParam(z.enum(locales)),
    category: optionalParam(z.string().regex(CONTENT_SLUG_PATTERN, "invalid_category")),
    criticality: optionalParam(z.enum(criticalityLevels)),
    q: optionalParam(z.string().trim().max(SEARCH_QUERY_MAX_LENGTH, "query_too_long")),
    sort: optionalParam(z.enum(articleSorts)),
    from: optionalParam(apiDateField),
    to: optionalParam(apiDateField),
    page: optionalParam(apiPageField),
    limit: optionalParam(apiLimitField),
  })
  .transform((data) => ({
    locale: data.locale ?? "fr",
    category: data.category,
    criticality: data.criticality,
    q: sanitizeSearchQuery(data.q),
    sort: data.sort ?? "recent",
    from: normalizeApiDate(data.from, "start"),
    to: normalizeApiDate(data.to, "end"),
    page: data.page ?? 1,
    limit: data.limit ?? API_DEFAULT_PAGE_SIZE,
  }))
  .refine((data) => isValidDateRange(data.from, data.to), {
    path: ["from"],
    message: "invalid_date_range",
  });

export type ArticleListQuery = z.infer<typeof articleListQuerySchema>;

export const articleDetailQuerySchema = z.object({
  locale: optionalParam(z.enum(locales)),
});

export const vulnerabilityListQuerySchema = z
  .object({
    severity: optionalParam(z.enum(cveSeverities)),
    exploited_in_wild: optionalParam(z.enum(["true", "false"])),
    product: optionalParam(z.string().trim().max(PRODUCT_QUERY_MAX_LENGTH, "product_too_long")),
    sort: optionalParam(z.enum(articleSorts)),
    from: optionalParam(apiDateField),
    to: optionalParam(apiDateField),
    page: optionalParam(apiPageField),
    limit: optionalParam(apiLimitField),
  })
  .transform((data) => ({
    severity: data.severity,
    exploited: data.exploited_in_wild === undefined ? undefined : data.exploited_in_wild === "true",
    product: sanitizeProductQuery(data.product),
    sort: data.sort ?? "recent",
    from: normalizeApiDate(data.from, "start"),
    to: normalizeApiDate(data.to, "end"),
    page: data.page ?? 1,
    limit: data.limit ?? API_DEFAULT_PAGE_SIZE,
  }))
  .refine((data) => isValidDateRange(data.from, data.to), {
    path: ["from"],
    message: "invalid_date_range",
  });

export type VulnerabilityListQuery = z.infer<typeof vulnerabilityListQuerySchema>;

export const categoryListQuerySchema = z.object({
  locale: optionalParam(z.enum(locales)),
});

export function safeParseQuery<T extends z.ZodType>(
  schema: T,
  searchParams: URLSearchParams,
):
  | { success: true; data: z.infer<T> }
  | { success: false; issues: { path: string; message: string }[] } {
  const result = schema.safeParse(Object.fromEntries(searchParams.entries()));

  if (result.success) {
    return { success: true, data: result.data };
  }

  return {
    success: false,
    issues: result.error.issues.map((issue) => ({
      path: issue.path.join(".") || "query",
      message: issue.message,
    })),
  };
}
