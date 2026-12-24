import { getDatabase } from "@/server/db";
import type { Reader } from "@/server/db/reader";

const visitor = globalThis as { essaiVisiteur?: string | null };

/** Même contrat que `src/server/db/reader.ts`, sans cookie de session. */
export async function getReader(): Promise<Reader | null> {
  const id = visitor.essaiVisiteur;
  const database = getDatabase();
  return database && (id ? (run) => database.asUser(id, run) : database.asVisitor);
}
