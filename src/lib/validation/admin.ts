import { z } from "zod";

import { cleanText } from "@/lib/ai/sanitize";
import { safeHttpsUrl } from "@/lib/content/structure";
import type { GlossaryEntry, LinkItem } from "@/lib/content/structure";
import {
  criticalityLevels,
  parseNewsFilters,
  type SearchParamsRecord,
} from "@/lib/validation/content";
import type { ArticleRow, ArticleStatus, CriticalityLevel } from "@/types/database";

/**
 * Validation de l'administration des articles.
 *
 * Les listes sont saisies à raison d'un élément par ligne ; le glossaire et les
 * références utilisent `texte | valeur`. Une ligne mal formée est signalée
 * (jamais ignorée), sous forme de code traduit par l'interface.
 */

/** Identifiant présent dans une URL d'administration. */
export const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const REVIEW_INTENTS = ["save", "publish", "to_review", "reject"] as const;
export type ReviewIntent = (typeof REVIEW_INTENTS)[number];

export const ARTICLE_STATUSES = [
  "pending_review",
  "published",
  "rejected",
  "draft",
  "archived",
] as const satisfies readonly ArticleStatus[];

export type ReviewFieldError =
  "required" | "too_long" | "too_many" | "invalid_line" | "invalid" | "generic";

export type ArticleContent = Pick<
  ArticleRow,
  | "title"
  | "summary"
  | "technical_analysis"
  | "deep_analysis"
  | "potential_impacts"
  | "affected_audiences"
  | "defensive_recommendations"
  | "confirmed_facts"
  | "hypotheses"
  | "criticality"
  | "is_premium"
> & { glossary: GlossaryEntry[]; reference_links: LinkItem[] };

export type ReviewTextField = Exclude<keyof ArticleContent, "criticality" | "is_premium">;
export type ReviewFieldErrors = Partial<
  Record<ReviewTextField | "reason" | "form", ReviewFieldError>
>;

export type ReviewRequest = {
  articleId: string;
  /** `updated_at` lu à l'ouverture de la fiche : détecte une modification concurrente. */
  version: string;
  intent: ReviewIntent;
  reason: string | null;
  /** Présents uniquement pour `save` et `publish`. */
  content: ArticleContent | null;
  categoryIds: string[] | null;
};

export type ParsedReviewForm =
  { ok: true; request: ReviewRequest } | { ok: false; fieldErrors: ReviewFieldErrors };

export const REASON_MAX_LENGTH = 500;
const SEPARATOR = " | ";

export function allowedIntents(status: ArticleStatus): readonly ReviewIntent[] {
  switch (status) {
    case "draft":
    case "pending_review":
      return ["save", "publish", "reject"];
    case "published":
      return ["save", "to_review"];
    case "rejected":
    case "archived":
      return ["to_review"];
  }
}

const singleLine = (value: string) => value.replace(/\s+/g, " ").trim();

function text(maxLength: number) {
  return z
    .string("invalid")
    .transform((value) => cleanText(value, Infinity))
    .pipe(z.string().max(maxLength, "too_long"));
}

const requiredText = (maxLength: number) => text(maxLength).pipe(z.string().min(1, "required"));
const optionalText = (maxLength: number) => text(maxLength).transform((value) => value || null);

const lines = z.string("invalid").transform((value) => [
  ...new Set(
    cleanText(value, Infinity)
      .split("\n")
      .map(singleLine)
      .filter((line) => line !== ""),
  ),
]);

function list(maxItems: number, maxLength: number) {
  return lines.pipe(z.array(z.string().max(maxLength, "too_long")).max(maxItems, "too_many"));
}

/** Lignes `gauche | droite`, converties par `build` (`null` si la ligne est invalide). */
function pairs<T>(
  maxItems: number,
  separatorIndex: (line: string) => number,
  build: PairBuilder<T>,
) {
  return lines.pipe(z.array(z.string()).max(maxItems, "too_many")).transform((entries, context) => {
    const items: T[] = [];

    for (const line of entries) {
      const index = separatorIndex(line);
      const item =
        index > 0
          ? build(line.slice(0, index).trim(), line.slice(index + SEPARATOR.length).trim())
          : null;

      if (item === null) {
        context.addIssue({ code: "custom", message: "invalid_line" });
        return z.NEVER;
      }

      items.push(item);
    }

    return items;
  });
}

type PairBuilder<T> = (left: string, right: string) => T | null;

export const contentSchema = z.object({
  title: requiredText(300).transform(singleLine),
  summary: requiredText(2500),
  technical_analysis: optionalText(12_000),
  deep_analysis: optionalText(20_000),
  confirmed_facts: list(15, 600),
  hypotheses: list(10, 600),
  potential_impacts: list(10, 500),
  affected_audiences: list(10, 300),
  defensive_recommendations: list(12, 600),
  glossary: pairs<GlossaryEntry>(
    12,
    (line) => line.indexOf(SEPARATOR),
    (term, definition) =>
      definition && term.length <= 160 && definition.length <= 1000 ? { term, definition } : null,
  ),
  // Dernier séparateur : un libellé peut contenir « | », une URL ne contient pas d'espace.
  reference_links: pairs<LinkItem>(
    30,
    (line) => line.lastIndexOf(SEPARATOR),
    (label, rawUrl) => {
      const url = safeHttpsUrl(rawUrl);
      return url && label.length <= 300 ? { label, url } : null;
    },
  ),
  criticality: z
    .union([z.literal(""), z.enum(criticalityLevels)], "invalid")
    .transform((value): CriticalityLevel | null => value || null),
  is_premium: z.boolean(),
});

const requestSchema = z.object({
  articleId: z.guid(),
  version: z.iso.datetime({ offset: true }),
  intent: z.enum(REVIEW_INTENTS),
});

const reasonSchema = requiredText(REASON_MAX_LENGTH);
const categoryIdsSchema = z.array(z.guid()).max(20);

const ERROR_CODES: readonly string[] = ["required", "too_long", "too_many", "invalid_line"];

export function toErrorCode(message: string): ReviewFieldError {
  return ERROR_CODES.includes(message) ? (message as ReviewFieldError) : "invalid";
}

export function parseReviewForm(formData: FormData): ParsedReviewForm {
  const base = requestSchema.safeParse({
    articleId: formData.get("articleId"),
    version: formData.get("version"),
    intent: formData.get("intent"),
  });

  if (!base.success) {
    return { ok: false, fieldErrors: { form: "invalid" } };
  }

  const { intent } = base.data;

  if (intent === "to_review") {
    return {
      ok: true,
      request: { ...base.data, reason: null, content: null, categoryIds: null },
    };
  }

  if (intent === "reject") {
    const reason = reasonSchema.safeParse(formData.get("reason"));

    if (!reason.success) {
      return {
        ok: false,
        fieldErrors: { reason: toErrorCode(reason.error.issues[0]?.message ?? "") },
      };
    }

    return {
      ok: true,
      request: { ...base.data, reason: reason.data, content: null, categoryIds: null },
    };
  }

  const categoryIds = categoryIdsSchema.safeParse(formData.getAll("categoryIds"));

  if (!categoryIds.success) {
    return { ok: false, fieldErrors: { form: "invalid" } };
  }

  const content = contentSchema.safeParse({
    ...Object.fromEntries(
      Object.keys(contentSchema.shape).map((field) => [field, formData.get(field)]),
    ),
    is_premium: formData.get("isPremium") === "on",
  });

  if (!content.success) {
    const fieldErrors: ReviewFieldErrors = {};

    for (const issue of content.error.issues) {
      const field = String(issue.path[0]);
      const key = (field === "criticality" ? "form" : field) as keyof ReviewFieldErrors;
      fieldErrors[key] ??= toErrorCode(issue.message);
    }

    return { ok: false, fieldErrors };
  }

  return {
    ok: true,
    request: {
      ...base.data,
      reason: null,
      content: content.data,
      categoryIds: [...new Set(categoryIds.data)],
    },
  };
}

function listToText(items: readonly string[]): string {
  return items.map(singleLine).join("\n");
}

/** Lit des objets `jsonb` et les présente en lignes `gauche | droite`. */
function pairsToText(items: readonly unknown[], left: string, right: string): string {
  return items
    .map((item) => {
      const record = (item ?? {}) as Record<string, unknown>;
      return [record[left], record[right]]
        .map((value) => (typeof value === "string" ? singleLine(value) : ""))
        .join(SEPARATOR);
    })
    .join("\n");
}

/** Textes initiaux du formulaire de relecture. */
export function toFormValues(
  article: Pick<ArticleRow, ReviewTextField>,
): Record<ReviewTextField, string> {
  return {
    title: article.title,
    summary: article.summary ?? "",
    technical_analysis: article.technical_analysis ?? "",
    deep_analysis: article.deep_analysis ?? "",
    confirmed_facts: listToText(article.confirmed_facts),
    hypotheses: listToText(article.hypotheses),
    potential_impacts: listToText(article.potential_impacts),
    affected_audiences: listToText(article.affected_audiences),
    defensive_recommendations: listToText(article.defensive_recommendations),
    glossary: pairsToText(article.glossary, "term", "definition"),
    reference_links: pairsToText(article.reference_links, "label", "url"),
  };
}

export type AdminFilters = {
  status: ArticleStatus | "all";
  criticality?: CriticalityLevel;
  q?: string;
  page: number;
};

/** Filtres de la liste d'administration (tolérants : une valeur invalide est ignorée). */
export function parseAdminFilters(params: SearchParamsRecord): AdminFilters {
  const { q, criticality, page } = parseNewsFilters(params);
  const status = [params.status].flat()[0];

  return {
    status:
      status === "all" ? "all" : (ARTICLE_STATUSES.find((s) => s === status) ?? "pending_review"),
    ...(criticality ? { criticality } : {}),
    ...(q ? { q } : {}),
    page,
  };
}
