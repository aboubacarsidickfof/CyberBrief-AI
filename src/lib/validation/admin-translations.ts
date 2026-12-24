import { z } from "zod";

import {
  contentSchema,
  toErrorCode,
  toFormValues,
  type ReviewFieldError,
} from "@/lib/validation/admin";
import type { ArticleRow } from "@/types/database";

/** Validation de la traduction d'un article, avec les règles de l'article. */

/** Le français est la langue de rédaction, l'anglais la seule traduction. */
export const TRANSLATION_LOCALE = "en";

/** Champs traduits ; les références gardent leur langue d'origine. */
export const TRANSLATED_FIELDS = [
  "title",
  "summary",
  "technical_analysis",
  "deep_analysis",
  "confirmed_facts",
  "hypotheses",
  "potential_impacts",
  "affected_audiences",
  "defensive_recommendations",
  "glossary",
] as const;

export type TranslatedField = (typeof TRANSLATED_FIELDS)[number];
export type TranslatableContent = Pick<ArticleRow, TranslatedField>;

export const TRANSLATION_INTENTS = ["save", "publish", "unpublish"] as const;
export type TranslationIntent = (typeof TRANSLATION_INTENTS)[number];

export type TranslationFieldErrors = Partial<Record<TranslatedField | "form", ReviewFieldError>>;

const translationSchema = contentSchema.omit({
  reference_links: true,
  criticality: true,
  is_premium: true,
});

const requestSchema = z.object({
  articleId: z.guid(),
  /** `updated_at` de la traduction lue à l'ouverture. */
  version: z.iso.datetime({ offset: true }),
  intent: z.enum(TRANSLATION_INTENTS),
  /** Empreinte du français affiché à côté : c'est ce texte qui a été relu. */
  sourceFingerprint: z.string().regex(/^[0-9a-f]{64}$/),
});

export type TranslationRequest = z.output<typeof requestSchema> & {
  /** Absent pour `unpublish`. */
  content: z.output<typeof translationSchema> | null;
};

export type ParsedTranslationForm =
  { ok: true; request: TranslationRequest } | { ok: false; fieldErrors: TranslationFieldErrors };

export function parseTranslationForm(formData: FormData): ParsedTranslationForm {
  const values = Object.fromEntries(formData);
  const base = requestSchema.safeParse(values);

  if (!base.success) {
    return { ok: false, fieldErrors: { form: "invalid" } };
  }

  if (base.data.intent === "unpublish") {
    return { ok: true, request: { ...base.data, content: null } };
  }

  const content = translationSchema.safeParse(values);

  if (!content.success) {
    const fieldErrors: TranslationFieldErrors = {};

    for (const issue of content.error.issues) {
      fieldErrors[issue.path[0] as TranslatedField] ??= toErrorCode(issue.message);
    }

    return { ok: false, fieldErrors };
  }

  return { ok: true, request: { ...base.data, content: content.data } };
}

const prepareSchema = z.object({
  articleId: z.guid(),
  /** Vide : aucune traduction n'existait à l'ouverture. */
  version: z
    .union([z.literal(""), z.iso.datetime({ offset: true })])
    .transform((value) => value || null),
});

export type PrepareTranslationRequest = z.output<typeof prepareSchema>;

export function parsePrepareForm(formData: FormData): PrepareTranslationRequest | null {
  return prepareSchema.safeParse(Object.fromEntries(formData)).data ?? null;
}

/** Textes du formulaire, pour la traduction comme pour le français affiché à côté. */
export function toTranslationFormValues(
  content: TranslatableContent,
): Record<TranslatedField, string> {
  const values = toFormValues({ ...content, reference_links: [] });

  return Object.fromEntries(TRANSLATED_FIELDS.map((field) => [field, values[field]])) as Record<
    TranslatedField,
    string
  >;
}
