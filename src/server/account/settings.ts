import type { FollowRequest } from "@/lib/validation/account";
import type { UserRole } from "@/types/database";

/**
 * Catégories suivies et suppression du compte : règles, sans accès réseau.
 * Les lectures renvoient `null` et les écritures `false` en cas d'échec.
 */

export type AccountRepository = {
  listActiveCategoryIds: () => Promise<string[] | null>;
  /** Y compris les catégories désactivées depuis. */
  listFollowedCategoryIds: (userId: string) => Promise<string[] | null>;
  follow: (userId: string, categoryIds: string[]) => Promise<boolean>;
  unfollow: (userId: string, categoryIds: string[]) => Promise<boolean>;
};

export type FollowResult = "ok" | "not_found" | "unavailable";

/** N'écrit que les différences ; une catégorie désactivée, absente du formulaire, reste suivie. */
export async function saveFollowedCategories(
  requested: string[],
  repository: AccountRepository,
  userId: string,
): Promise<FollowResult> {
  const [active, followed] = await Promise.all([
    repository.listActiveCategoryIds(),
    repository.listFollowedCategoryIds(userId),
  ]);

  if (!active || !followed) {
    return "unavailable";
  }

  const added = active.filter((id) => requested.includes(id) && !followed.includes(id));
  const removed = active.filter((id) => !requested.includes(id) && followed.includes(id));

  if (added.length > 0 && !(await repository.follow(userId, added))) {
    return "unavailable";
  }

  if (removed.length > 0 && !(await repository.unfollow(userId, removed))) {
    return "unavailable";
  }

  return "ok";
}

export async function followCategory(
  { categoryId, followed }: FollowRequest,
  repository: AccountRepository,
  userId: string,
): Promise<FollowResult> {
  if (!followed) {
    return (await repository.unfollow(userId, [categoryId])) ? "ok" : "unavailable";
  }

  const active = await repository.listActiveCategoryIds();

  if (active && !active.includes(categoryId)) {
    return "not_found";
  }

  return active && (await repository.follow(userId, [categoryId])) ? "ok" : "unavailable";
}

export type DeletionRepository = {
  getRole: (userId: string) => Promise<UserRole | null>;
  /** Le compte a-t-il validé un article ou une traduction ? */
  hasValidations: (userId: string) => Promise<boolean | null>;
  checkPassword: (
    user: { id: string; email: string },
    password: string,
  ) => Promise<"ok" | "invalid" | "rate_limited" | "error">;
  /** Annule l'abonnement payant ; faux si un débit reste possible. */
  cancelBilling: (userId: string) => Promise<boolean>;
  deleteUser: (userId: string) => Promise<boolean>;
};

export type DeletionResult =
  | "ok"
  | "admin"
  | "validator"
  | "invalid_password"
  | "rate_limited"
  | "billing_unavailable"
  | "unavailable";

/**
 * Suppression définitive. Un administrateur ne peut pas supprimer son compte :
 * il en reste ainsi toujours un. Un validateur non plus : la base conserve
 * l'auteur de chaque validation humaine.
 */
export async function deleteAccount(
  user: { id: string; email: string },
  password: string,
  repository: DeletionRepository,
): Promise<DeletionResult> {
  const role = await repository.getRole(user.id);

  if (role === null || role === "admin") {
    return role ?? "unavailable";
  }

  const isValidator = await repository.hasValidations(user.id);

  if (isValidator !== false) {
    return isValidator ? "validator" : "unavailable";
  }

  switch (await repository.checkPassword(user, password)) {
    case "invalid":
      return "invalid_password";
    case "rate_limited":
      return "rate_limited";
    case "error":
      return "unavailable";
    case "ok":
      if (!(await repository.cancelBilling(user.id))) {
        return "billing_unavailable";
      }

      return (await repository.deleteUser(user.id)) ? "ok" : "unavailable";
  }
}
