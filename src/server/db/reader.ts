import "server-only";

import { io } from "next/cache";

import { getCurrentUser } from "@/lib/auth/dal";

import { getDatabase, type Tx } from "./index";

/** Exécute une demande avec les droits de la personne qui consulte la page. */
export type Reader = <T>(run: (tx: Tx) => Promise<T>) => Promise<T>;

/**
 * Accès de la session courante, ou d'un visiteur sans compte : la base (RLS)
 * décide de ce qui est visible. `null` si la base n'est pas configurée.
 *
 * À appeler hors de tout `try` : pendant un pré-rendu, Next.js s'arrête ici.
 */
export async function getReader(): Promise<Reader | null> {
  const database = getDatabase();

  if (!database) {
    return null;
  }

  const user = await getCurrentUser();
  await io();

  return user ? (run) => database.asUser(user.id, run) : database.asVisitor;
}
