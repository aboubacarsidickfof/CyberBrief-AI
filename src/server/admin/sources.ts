import type { SourceContent, SourceRequest } from "@/lib/validation/admin-sources";
import type { SourceRow } from "@/types/database";

import type { AdminLogEntry, AdminLogWriter } from "./log";

/**
 * Cœur de la gestion des sources, indépendant de Supabase (dépôt injecté).
 * Mêmes garanties que la relecture : trace écrite avant la modification et
 * version revérifiée dans l'écriture.
 */

export type SourceRepository = AdminLogWriter & {
  getSource(
    id: string,
  ): Promise<{ status: "ok"; source: SourceRow } | { status: "not_found" } | { status: "error" }>;
  insertSource(
    row: SourceContent & Pick<SourceRow, "id" | "slug">,
  ): Promise<"created" | "slug_taken" | "error">;
  updateSource(
    id: string,
    version: string,
    patch: SourceContent,
  ): Promise<"updated" | "conflict" | "error">;
};

export type SaveSourceResult = {
  status: "ok" | "not_found" | "conflict" | "slug_taken" | "unavailable";
};

type SaveSourceDeps = { repository: SourceRepository; actorId: string; createId?: () => string };

export async function saveSource(
  request: SourceRequest,
  { repository, actorId, createId = () => crypto.randomUUID() }: SaveSourceDeps,
): Promise<SaveSourceResult> {
  const { content } = request;

  if (request.mode === "create") {
    const id = createId();

    return traced(
      repository,
      {
        actor_id: actorId,
        action: "source.create",
        entity_type: "source",
        entity_id: id,
        metadata: { slug: request.slug, is_active: content.is_active },
      },
      () => repository.insertSource({ id, slug: request.slug, ...content }),
    );
  }

  const { sourceId, version } = request;
  const found = await repository.getSource(sourceId);

  if (found.status !== "ok") {
    return { status: found.status === "not_found" ? "not_found" : "unavailable" };
  }

  const { source } = found;

  if (source.updated_at !== version) {
    return { status: "conflict" };
  }

  return traced(
    repository,
    {
      actor_id: actorId,
      action: "source.update",
      entity_type: "source",
      entity_id: sourceId,
      metadata: {
        changed_fields: (Object.keys(content) as (keyof SourceContent)[]).filter(
          (field) => content[field] !== source[field],
        ),
        is_active: content.is_active,
      },
    },
    () => repository.updateSource(sourceId, version, content),
  );
}

async function traced(
  repository: SourceRepository,
  entry: AdminLogEntry,
  write: () => Promise<"created" | "updated" | "conflict" | "slug_taken" | "error">,
): Promise<SaveSourceResult> {
  const logId = await repository.insertLog(entry);

  if (logId === null) {
    return { status: "unavailable" };
  }

  const outcome = await write();

  if (outcome === "created" || outcome === "updated") {
    return { status: "ok" };
  }

  await repository.markLogFailed(logId, entry, outcome === "error" ? "error" : "conflict");
  return { status: outcome === "error" ? "unavailable" : outcome };
}
