import { z } from "zod";

import type { Locale } from "@/lib/i18n/config";

import { displayNameSchema, localeSchema, loginSchema } from "./auth";

/** Saisie des réglages du compte. L'identité vient toujours de la session. */

const MAX_CATEGORIES = 200;

const profileSchema = z.object({ displayName: displayNameSchema, locale: localeSchema });
const categoriesSchema = z.array(z.uuid()).max(MAX_CATEGORIES);
const followSchema = z.object({
  categoryId: z.uuid(),
  followed: z.enum(["true", "false"]).transform((value) => value === "true"),
});

export type ProfilePatch = { display_name: string | null; locale: Locale };
export type FollowRequest = z.infer<typeof followSchema>;

export function parseProfileForm(
  formData: FormData,
): { ok: true; profile: ProfilePatch } | { ok: false; code: "display_name_invalid" | "invalid" } {
  const { data, error } = profileSchema.safeParse(Object.fromEntries(formData));

  if (error) {
    const isName = error.issues.some((issue) => issue.path[0] === "displayName");
    return { ok: false, code: isName ? "display_name_invalid" : "invalid" };
  }

  return { ok: true, profile: { display_name: data.displayName || null, locale: data.locale } };
}

export function parseCategoriesForm(formData: FormData): string[] | null {
  const { data } = categoriesSchema.safeParse(formData.getAll("categoryIds"));
  return data ? [...new Set(data)] : null;
}

export function parseFollowForm(formData: FormData): FollowRequest | null {
  return followSchema.safeParse(Object.fromEntries(formData)).data ?? null;
}

/** Mot de passe ressaisi avant la suppression du compte. */
export function parseDeletionForm(formData: FormData): string | null {
  return loginSchema.shape.password.safeParse(formData.get("password")).data ?? null;
}
