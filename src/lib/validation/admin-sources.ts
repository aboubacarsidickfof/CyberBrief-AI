import { z } from "zod";

import { cleanText } from "@/lib/ai/sanitize";
import { AUTOMATION_SOURCE_SLUG_PATTERN } from "@/lib/automation/schemas";
import { safeHttpsUrl } from "@/lib/content/structure";
import type { SourceKind, SourceRow } from "@/types/database";

/** Validation du formulaire des sources (codes d'erreur traduits par l'interface). */

export const SOURCE_KINDS = [
  "official",
  "vendor",
  "rss",
  "api",
  "gmail",
  "manual",
] as const satisfies readonly SourceKind[];

export type SourceContent = Pick<
  SourceRow,
  "name" | "kind" | "url" | "feed_url" | "gmail_label" | "reliability" | "is_active"
>;

export type SourceFieldError = "required" | "too_long" | "invalid" | "taken";
export type SourceFieldErrors = Partial<
  Record<Exclude<keyof SourceContent, "is_active"> | "slug" | "form", SourceFieldError>
>;

export type SourceRequest =
  | { mode: "create"; slug: string; content: SourceContent }
  /** `version` : `updated_at` lu à l'ouverture, détecte une modification concurrente. */
  | { mode: "update"; sourceId: string; version: string; content: SourceContent };

export type ParsedSourceForm =
  { ok: true; request: SourceRequest } | { ok: false; fieldErrors: SourceFieldErrors };

const line = (maxLength: number) =>
  z
    .string("invalid")
    .transform((value) => cleanText(value, Infinity).replace(/\s+/g, " ").trim())
    .pipe(z.string().max(maxLength, "too_long"));
const requiredLine = (maxLength: number) => line(maxLength).pipe(z.string().min(1, "required"));

const httpsUrl = z.string("invalid").transform((value, context) => {
  if (value.trim() === "") {
    return null;
  }

  const url = safeHttpsUrl(value);

  if (!url) {
    context.addIssue({ code: "custom", message: "invalid" });
    return z.NEVER;
  }

  return url;
});

const slugSchema = requiredLine(80).pipe(
  z.string().regex(AUTOMATION_SOURCE_SLUG_PATTERN, "invalid"),
);

const contentSchema = z.object({
  name: requiredLine(160),
  kind: z.enum(SOURCE_KINDS, "invalid"),
  url: httpsUrl,
  feed_url: httpsUrl,
  gmail_label: line(160).transform((value) => value || null),
  reliability: z
    .enum(["", "1", "2", "3", "4", "5"], "invalid")
    .transform((value) => (value ? Number(value) : null)),
  is_active: z.boolean(),
});

const createSchema = z.object({ slug: slugSchema, ...contentSchema.shape });
const targetSchema = z.object({
  sourceId: z.guid(),
  version: z.iso.datetime({ offset: true }),
});

const ERROR_CODES: readonly string[] = ["required", "too_long"];

function toFieldErrors(error: z.ZodError): SourceFieldErrors {
  const found = new Map<string, SourceFieldError>();

  for (const issue of error.issues) {
    const field = String(issue.path[0]);

    if (!found.has(field)) {
      found.set(
        field,
        ERROR_CODES.includes(issue.message) ? (issue.message as SourceFieldError) : "invalid",
      );
    }
  }

  // Ordre du formulaire.
  return Object.fromEntries(
    Object.keys(toSourceFormValues(null)).flatMap((field) => {
      const code = found.get(field);
      return code ? [[field, code]] : [];
    }),
  );
}

export function parseSourceForm(formData: FormData): ParsedSourceForm {
  const values = {
    ...Object.fromEntries(
      Object.keys(createSchema.shape).map((field) => [field, formData.get(field)]),
    ),
    is_active: formData.get("isActive") === "on",
  };

  if (!formData.has("sourceId")) {
    const parsed = createSchema.safeParse(values);

    if (!parsed.success) {
      return { ok: false, fieldErrors: toFieldErrors(parsed.error) };
    }

    const { slug, ...content } = parsed.data;
    return { ok: true, request: { mode: "create", slug, content } };
  }

  const target = targetSchema.safeParse({
    sourceId: formData.get("sourceId"),
    version: formData.get("version"),
  });

  if (!target.success) {
    return { ok: false, fieldErrors: { form: "invalid" } };
  }

  // L'identifiant n'est jamais relu ici : n8n s'en sert pour désigner la source.
  const content = contentSchema.safeParse(values);

  return content.success
    ? { ok: true, request: { mode: "update", ...target.data, content: content.data } }
    : { ok: false, fieldErrors: toFieldErrors(content.error) };
}

/** Valeurs initiales du formulaire (`null` : nouvelle source). */
export function toSourceFormValues(source: SourceRow | null) {
  return {
    name: source?.name ?? "",
    slug: source?.slug ?? "",
    kind: source?.kind ?? "official",
    url: source?.url ?? "",
    feed_url: source?.feed_url ?? "",
    gmail_label: source?.gmail_label ?? "",
    reliability: source?.reliability ? String(source.reliability) : "",
  };
}
