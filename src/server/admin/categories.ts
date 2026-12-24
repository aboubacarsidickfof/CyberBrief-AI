import type {
  CategoryContent,
  CategoryRequest,
  CategoryText,
  CategoryTexts,
} from "@/lib/validation/admin-categories";
import type { CategoryRow } from "@/types/database";

import { traced, type AdminLogWriter } from "./log";

/** Cœur de la gestion des catégories, indépendant de Supabase (dépôt injecté). */

export type AdminCategoryRecord = CategoryContent &
  Pick<CategoryRow, "id" | "slug" | "updated_at"> & { texts: Partial<CategoryTexts> };

export type CategoryRepository = AdminLogWriter & {
  getCategory(
    id: string,
  ): Promise<{ status: "ok"; category: AdminCategoryRecord } | { status: "not_found" | "error" }>;
  insertCategory(
    row: CategoryContent & Pick<CategoryRow, "id" | "slug">,
  ): Promise<"created" | "slug_taken" | "error">;
  updateCategory(
    id: string,
    version: string,
    patch: CategoryContent,
  ): Promise<"updated" | "conflict" | "error">;
  saveTexts(id: string, texts: CategoryTexts): Promise<boolean>;
};

export type SaveCategoryResult = {
  status: "ok" | "not_found" | "conflict" | "slug_taken" | "texts_failed" | "unavailable";
  categoryId?: string;
};

type SaveCategoryDeps = {
  repository: CategoryRepository;
  actorId: string;
  createId?: () => string;
};

export async function saveCategory(
  request: CategoryRequest,
  { repository, actorId, createId = () => crypto.randomUUID() }: SaveCategoryDeps,
): Promise<SaveCategoryResult> {
  const { content, texts } = request;
  let id: string;
  let written: Pick<SaveCategoryResult, "status">;

  if (request.mode === "create") {
    const { slug } = request;
    id = createId();
    written = await traced(
      repository,
      {
        actor_id: actorId,
        action: "category.create",
        entity_type: "category",
        entity_id: id,
        metadata: { slug, is_active: content.is_active },
      },
      () => repository.insertCategory({ id, slug, ...content }),
    );
  } else {
    const { version } = request;
    id = request.categoryId;
    const found = await repository.getCategory(id);

    if (found.status !== "ok") {
      return { status: found.status === "not_found" ? "not_found" : "unavailable" };
    }

    if (found.category.updated_at !== version) {
      return { status: "conflict" };
    }

    written = await traced(
      repository,
      {
        actor_id: actorId,
        action: "category.update",
        entity_type: "category",
        entity_id: id,
        metadata: {
          changed_fields: changedFields(request, found.category),
          is_active: content.is_active,
        },
      },
      () => repository.updateCategory(id, version, content),
    );
  }

  if (written.status !== "ok") {
    return written;
  }

  return {
    status: (await repository.saveTexts(id, texts)) ? "ok" : "texts_failed",
    categoryId: id,
  };
}

function changedFields(
  { content, texts }: CategoryRequest,
  category: AdminCategoryRecord,
): string[] {
  const textFields = (["fr", "en"] as const).flatMap((locale) =>
    (["name", "description"] as const satisfies readonly (keyof CategoryText)[])
      .filter((key) => texts[locale][key] !== (category.texts[locale]?.[key] ?? null))
      .map((key) => `${key}_${locale}`),
  );

  return [
    ...(["sort_order", "is_active"] as const).filter((key) => content[key] !== category[key]),
    ...textFields,
  ];
}
