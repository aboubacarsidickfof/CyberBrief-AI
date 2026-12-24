import "server-only";

import { getServerEnv } from "@/lib/env.server";

import { createDatabase, type DatabaseAccess } from "./access";

export type { Tx } from "./access";

/** Conservée entre deux rechargements en développement, pour ne pas ouvrir sans fin. */
const shared = globalThis as { cyberbriefDatabase?: { url: string; access: DatabaseAccess } };

/** `null` tant que `DATABASE_URL` n'est pas renseignée. */
export function getDatabase(): DatabaseAccess | null {
  const url = getServerEnv().DATABASE_URL;

  if (!url) {
    return null;
  }

  if (shared.cyberbriefDatabase?.url !== url) {
    void shared.cyberbriefDatabase?.access.close();
    shared.cyberbriefDatabase = { url, access: createDatabase(url) };
  }

  return shared.cyberbriefDatabase.access;
}
