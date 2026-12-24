import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { authPath } from "@/lib/auth/paths";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getAccounts, getVisitorHeaders } from "@/server/auth";
import { getDatabase } from "@/server/db";
import type { UserRole } from "@/types/database";

/**
 * Data Access Layer (DAL) d'authentification.
 *
 * Toute lecture de session ou de rôle passe par ces fonctions, appelées côté
 * serveur uniquement. L'identité provient d'une session relue dans la base,
 * jamais d'un cookie ou d'un en-tête non vérifié.
 */

export type CurrentUser = {
  id: string;
  email: string | null;
  displayName: string | null;
  role: UserRole;
  locale: Locale | null;
  createdAt: string | null;
  /** Session, qui prend fin à la déconnexion. */
  sessionId: string | null;
};

const KNOWN_ROLES: readonly UserRole[] = ["visitor", "free", "pro", "business", "admin"];

function readRole(value: unknown): UserRole | null {
  return typeof value === "string" && (KNOWN_ROLES as readonly string[]).includes(value)
    ? (value as UserRole)
    : null;
}

/**
 * Retourne l'utilisateur authentifié courant, ou `null`.
 * Mémoïsé : une seule lecture par requête, même si plusieurs composants
 * appellent la fonction.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const accounts = getAccounts();
  const database = getDatabase();

  if (!accounts || !database) {
    return null;
  }

  const visitor = await getVisitorHeaders();

  try {
    const { session } = await accounts.readSession(visitor);

    if (!session) {
      return null;
    }

    const { userId, email, sessionId } = session;
    const account = await database.asUser(userId, (tx) =>
      tx
        .selectFrom("profiles")
        .leftJoin("user_roles", "user_roles.user_id", "profiles.id")
        .select([
          "profiles.display_name",
          "profiles.locale",
          "profiles.created_at",
          "user_roles.role",
        ])
        .where("profiles.id", "=", userId)
        .executeTakeFirst(),
    );

    return {
      id: userId,
      email,
      displayName: account?.display_name ?? null,
      // En cas de doute, le rôle le moins privilégié est retenu.
      role: readRole(account?.role) ?? "free",
      locale: account?.locale && isLocale(account.locale) ? account.locale : null,
      createdAt: account?.created_at ?? null,
      sessionId,
    };
  } catch {
    console.error("[auth] session read failed");
    return null;
  }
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
