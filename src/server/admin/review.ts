import { allowedIntents, type ArticleContent, type ReviewRequest } from "@/lib/validation/admin";
import type { ArticleRow } from "@/types/database";

import type { AdminLogEntry, AdminLogWriter } from "./log";

/**
 * Cœur de la relecture d'un article, indépendant de Supabase (dépôt injecté).
 *
 * - La trace est écrite avant la modification : sans trace, rien ne change.
 *   Si la modification n'aboutit pas, la trace est annotée, jamais supprimée.
 * - La version lue à l'ouverture est revérifiée dans l'écriture elle-même :
 *   le travail d'un autre administrateur n'est jamais écrasé.
 */

export type ArticlePatch = Partial<
  ArticleContent & Pick<ArticleRow, "status" | "published_at" | "validated_by" | "validated_at">
>;

export type ReviewRepository = AdminLogWriter & {
  getArticle(
    id: string,
  ): Promise<{ status: "ok"; article: ArticleRow } | { status: "not_found" } | { status: "error" }>;
  updateArticle(
    id: string,
    version: string,
    patch: ArticlePatch,
  ): Promise<"updated" | "conflict" | "error">;
  setCategories(id: string, categoryIds: string[]): Promise<boolean>;
  /** Prévient les lecteurs concernés, une seule fois par article. */
  sendAlerts(id: string): Promise<boolean>;
};

export type ReviewResult = {
  status:
    | "ok"
    | "not_found"
    | "conflict"
    | "invalid_transition"
    | "unavailable"
    | "categories_failed"
    | "alerts_failed";
};

function buildPatch(
  { intent, content }: ReviewRequest,
  article: ArticleRow,
  actorId: string,
  now: string,
): ArticlePatch {
  const validation = { validated_by: actorId, validated_at: now };
  const noValidation = { published_at: null, validated_by: null, validated_at: null };

  switch (intent) {
    case "save":
      // Corriger un article en ligne vaut nouvelle validation de son contenu.
      return { ...content, ...(article.status === "published" ? validation : {}) };
    case "publish":
      return { ...content, status: "published", published_at: now, ...validation };
    case "to_review":
      return { status: "pending_review", ...noValidation };
    case "reject":
      return { status: "rejected", ...noValidation };
  }
}

function changedFields(content: ArticleContent, article: ArticleRow): string[] {
  return (Object.keys(content) as (keyof ArticleContent)[]).filter((field) =>
    typeof content[field] === "object" && content[field] !== null
      ? canonicalJson(content[field]) !== canonicalJson(article[field])
      : content[field] !== article[field],
  );
}

/** JSON à clés triées : `jsonb` ne conserve pas l'ordre des clés. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, entry: unknown) =>
    typeof entry === "object" && entry !== null && !Array.isArray(entry)
      ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => (a < b ? -1 : 1)))
      : entry,
  );
}

export async function reviewArticle(
  request: ReviewRequest,
  deps: { repository: ReviewRepository; actorId: string; now?: () => Date },
): Promise<ReviewResult> {
  const { repository, actorId } = deps;
  const { articleId, version, intent, content, categoryIds, reason } = request;
  const found = await repository.getArticle(articleId);

  if (found.status !== "ok") {
    return { status: found.status === "not_found" ? "not_found" : "unavailable" };
  }

  const { article } = found;

  if (article.updated_at !== version) {
    return { status: "conflict" };
  }

  if (!allowedIntents(article.status).includes(intent)) {
    return { status: "invalid_transition" };
  }

  const patch = buildPatch(request, article, actorId, (deps.now?.() ?? new Date()).toISOString());
  const entry: AdminLogEntry = {
    actor_id: actorId,
    action: `article.${intent}`,
    entity_type: "article",
    entity_id: articleId,
    metadata: {
      from: article.status,
      to: patch.status ?? article.status,
      ...(reason ? { reason } : {}),
      ...(content
        ? { changed_fields: changedFields(content, article), title_before: article.title }
        : {}),
    },
  };
  const logId = await repository.insertLog(entry);

  if (logId === null) {
    return { status: "unavailable" };
  }

  const updated = await repository.updateArticle(articleId, version, patch);

  if (updated !== "updated") {
    await repository.markLogFailed(logId, entry, updated);
    return { status: updated === "conflict" ? "conflict" : "unavailable" };
  }

  if (categoryIds && !(await repository.setCategories(articleId, categoryIds))) {
    return { status: "categories_failed" };
  }

  // Après les catégories, dont dépendent les alertes. L'envoi n'a lieu qu'une
  // fois par article : enregistrer un article en ligne le relance s'il a échoué.
  const isPublished = (patch.status ?? article.status) === "published";

  if (isPublished && !(await repository.sendAlerts(articleId))) {
    return { status: "alerts_failed" };
  }

  return { status: "ok" };
}
