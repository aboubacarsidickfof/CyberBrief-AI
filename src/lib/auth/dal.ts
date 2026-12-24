import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { authPath } from "@/lib/auth/paths";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { UserRole } from "@/types/database";

/**
 * Data Access Layer (DAL) d'authentification.
 *
 * Toute lecture de session ou de rôle passe par ces fonctions, appelées côté
 * serveur uniquement. L'identité provient des claims vérifiés par Supabase
 * (`getClaims()`), jamais d'un cookie ou d'un en-tête non vérifié.
 */

export type CurrentUser = {
  id: string;
  email: string | null;
  displayName: string | null;
  role: UserRole;
  locale: Locale | null;
  createdAt: string | null;
  /** Session Supabase, qui prend fin à la déconnexion. */
  sessionId: string | null;
};

type ClaimsLike = {
  sub?: unknown;
  email?: unknown;
  session_id?: unknown;
  user_metadata?: Record<string, unknown> | null;
};

const KNOWN_ROLES: readonly UserRole[] = ["visitor", "free", "pro", "business", "admin"];

function readRole(value: unknown): UserRole | null {
  return typeof value === "string" && (KNOWN_ROLES as readonly string[]).includes(value)
    ? (value as UserRole)
    : null;
}

function readMetadataString(metadata: Record<string, unknown> | null | undefined, key: string) {
  const value = metadata?.[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

/**
 * Retourne l'utilisateur authentifié courant, ou `null`.
 * Mémoïsé pour la durée d'une même requête React (une seule vérification
 * Supabase même si plusieurs composants appellent la fonction).
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return null;
  }

  let claims: ClaimsLike | null = null;

  try {
    const { data, error } = await supabase.auth.getClaims();

    if (error || !data?.claims) {
      return null;
    }

    claims = data.claims as ClaimsLike;
  } catch {
    return null;
  }

  const userId = typeof claims.sub === "string" ? claims.sub : null;

  if (!userId) {
    return null;
  }

  const [profileResult, roleResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("display_name, locale, created_at")
      .eq("id", userId)
      .maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", userId).maybeSingle(),
  ]);

  const profile = profileResult.error ? null : profileResult.data;
  const role = roleResult.error ? null : readRole(roleResult.data?.role);
  const localeValue = profile?.locale ?? readMetadataString(claims.user_metadata, "locale");

  return {
    id: userId,
    email: typeof claims.email === "string" ? claims.email : null,
    // Un nom effacé dans les réglages ne doit pas réapparaître depuis le jeton.
    displayName: profile
      ? profile.display_name
      : readMetadataString(claims.user_metadata, "display_name"),
    // En cas de doute, le rôle le moins privilégié est retenu.
    role: role ?? "free",
    locale: isLocale(localeValue ?? "") ? (localeValue as Locale) : null,
    createdAt: profile?.created_at ?? null,
    sessionId: typeof claims.session_id === "string" ? claims.session_id : null,
  };
});

/** Variante protégée : redirige vers la connexion si aucune session valide. */
export async function requireUser(locale: Locale, nextPath: string): Promise<CurrentUser> {
  const user = await getCurrentUser();

  if (!user) {
    const params = new URLSearchParams({ suivant: nextPath });
    redirect(`${authPath(locale, "login")}?${params.toString()}`);
  }

  return user;
}

/** Administration : redirige les autres rôles vers leur tableau de bord. */
export async function requireAdmin(locale: Locale, nextPath: string): Promise<CurrentUser> {
  const user = await requireUser(locale, nextPath);

  if (user.role !== "admin") {
    redirect(authPath(locale, "dashboard"));
  }

  return user;
}
