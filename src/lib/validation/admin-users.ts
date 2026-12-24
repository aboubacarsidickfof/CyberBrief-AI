import { z } from "zod";

import { parseNewsFilters, type SearchParamsRecord } from "@/lib/validation/content";
import type { UserRole } from "@/types/database";

/** Validation de la gestion des utilisateurs. */

export const ASSIGNABLE_ROLES = [
  "free",
  "pro",
  "business",
  "admin",
] as const satisfies readonly UserRole[];

export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export type UserFilters = { q?: string; role?: AssignableRole; page: number };

/** Filtres tolérants : une valeur invalide est ignorée. */
export function parseUserFilters(params: SearchParamsRecord): UserFilters {
  const { q, page } = parseNewsFilters(params);
  const requested = [params.role].flat()[0];
  const role = ASSIGNABLE_ROLES.find((entry) => entry === requested);

  return { ...(q ? { q } : {}), ...(role ? { role } : {}), page };
}

const roleSchema = z.object({
  userId: z.guid(),
  /** `updated_at` du rôle lu à l'ouverture : détecte une modification concurrente. */
  version: z.iso.datetime({ offset: true }),
  role: z.enum(ASSIGNABLE_ROLES),
});

export type RoleRequest = z.output<typeof roleSchema>;

export function parseRoleForm(formData: FormData): RoleRequest | null {
  return roleSchema.safeParse(Object.fromEntries(formData)).data ?? null;
}
