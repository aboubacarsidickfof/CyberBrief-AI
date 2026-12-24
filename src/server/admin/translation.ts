import { sha256Hex } from "@/lib/ai/fingerprint";
import {
  TRANSLATED_FIELDS,
  type TranslatableContent,
  type TranslationRequest,
} from "@/lib/validation/admin-translations";
import type { ArticleTranslationRow } from "@/types/database";

import { traced, type AdminLogWriter } from "./log";
import { canonicalJson } from "./review";

/** Relecture d'une traduction, indépendante de Supabase (dépôt injecté). */

export type TranslationPatch = Partial<
  Omit<ArticleTranslationRow, "article_id" | "locale" | "created_at" | "updated_at">
>;

export type TranslationReadResult =
  { status: "ok"; translation: ArticleTranslationRow | null } | { status: "error" };

export type TranslationRepository = AdminLogWriter & {
  getTranslation(articleId: string): Promise<TranslationReadResult>;
  /** `version` à `null` : la traduction ne doit pas encore exister. */
  saveTranslation(
    articleId: string,
    version: string | null,
    patch: TranslationPatch,
  ): Promise<"created" | "updated" | "conflict" | "error">;
};

export type ManageTranslationResult = {
  status: "ok" | "not_found" | "conflict" | "invalid_transition" | "unavailable";
};

/**
 * Empreinte du texte français traduit. Une date ne suffirait pas : dépublier
 * l'article la modifie sans changer le texte.
 */
export function computeSourceFingerprint(article: TranslatableContent): string {
  return sha256Hex(canonicalJson(TRANSLATED_FIELDS.map((field) => article[field])));
}

function buildPatch(
  { intent, content, sourceFingerprint }: TranslationRequest,
  isPublished: boolean,
  actorId: string,
  now: string,
): TranslationPatch {
  if (intent === "unpublish") {
    return { status: "pending_review", validated_by: null, validated_at: null };
  }

  return {
    ...content,
    source_fingerprint: sourceFingerprint,
    ...(intent === "publish" ? { status: "published" as const } : {}),
    // Corriger une traduction en ligne vaut nouvelle validation.
    ...(intent === "publish" || isPublished ? { validated_by: actorId, validated_at: now } : {}),
  };
}

export async function manageTranslation(
  request: TranslationRequest,
  deps: { repository: TranslationRepository; actorId: string; now?: () => Date },
): Promise<ManageTranslationResult> {
  const { repository, actorId } = deps;
  const { articleId, version, intent, content } = request;
  const found = await repository.getTranslation(articleId);

  if (found.status !== "ok") {
    return { status: "unavailable" };
  }

  const { translation } = found;

  if (!translation) {
    return { status: "not_found" };
  }

  if (translation.updated_at !== version) {
    return { status: "conflict" };
  }

  const isPublished = translation.status === "published";

  if (intent !== "save" && isPublished !== (intent === "unpublish")) {
    return { status: "invalid_transition" };
  }

  const now = (deps.now?.() ?? new Date()).toISOString();
  const patch = buildPatch(request, isPublished, actorId, now);

  return traced(
    repository,
    {
      actor_id: actorId,
      action: `translation.${intent}`,
      entity_type: "article",
      entity_id: articleId,
      metadata: {
        locale: translation.locale,
        ...(content
          ? {
              changed_fields: TRANSLATED_FIELDS.filter(
                (field) => canonicalJson(content[field]) !== canonicalJson(translation[field]),
              ),
            }
          : {}),
      },
    },
    () => repository.saveTranslation(articleId, version, patch),
  );
}
