import "server-only";

import { getDatabase, type Tx } from "@/server/db";
import { ALREADY_EXISTS, attempt } from "@/server/db/attempt";
import { getReader, type Reader } from "@/server/db/reader";

export type AdminAccess = {
  /** Session de l'administrateur : la RLS (`is_admin()`) reste active. */
  session: Reader;
  /** `service_role` : journal d'administration et colonnes qu'aucun compte ne lit. */
  trusted: Reader;
};

/** L'action vérifie le rôle avant d'en faire usage. */
export async function getAdminAccess(): Promise<AdminAccess | null> {
  const database = getDatabase();
  const session = await getReader();

  return database && session ? { session, trusted: database.asService } : null;
}

type Read<K extends string, T> =
  ({ status: "ok" } & Record<K, T>) | { status: "not_found" } | { status: "error" };

/** Lecture d'une seule ligne, rangée sous `key`. */
export async function readOne<K extends string, T>(
  key: K,
  access: Reader,
  run: (tx: Tx) => Promise<T | undefined>,
): Promise<Read<K, T>> {
  const read = await attempt(`[admin] ${key} read`, () => access(run));

  if (!read.ok) {
    return { status: "error" };
  }

  return read.value === undefined
    ? { status: "not_found" }
    : ({ status: "ok", [key]: read.value } as Read<K, T>);
}

/** Création dont l'identifiant lisible (`slug`) peut déjà être pris. */
export async function insertWithSlug(
  label: string,
  access: Reader,
  run: (tx: Tx) => Promise<unknown>,
): Promise<"created" | "slug_taken" | "error"> {
  const saved = await attempt(`[admin] ${label} insert`, () => access(run), ALREADY_EXISTS);

  if (saved.ok) {
    return "created";
  }

  return saved.code === ALREADY_EXISTS ? "slug_taken" : "error";
}

/** `run` ne trouve aucune ligne si la version relue par l'administrateur est dépassée. */
export async function updateVersion(
  label: string,
  access: Reader,
  run: (tx: Tx) => Promise<object | undefined>,
): Promise<"updated" | "conflict" | "error"> {
  const saved = await attempt(`[admin] ${label} update`, () => access(run));

  if (!saved.ok) {
    return "error";
  }

  return saved.value ? "updated" : "conflict";
}
