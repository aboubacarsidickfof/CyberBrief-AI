import { sql } from "kysely";

import { attempt } from "@/server/db/attempt";
import type { Reader } from "@/server/db/reader";

export type MonthlyUsage = { totalUsd: number; analyses: number; failures: number };

/**
 * Coût des analyses IA du mois, partagé par le plafond et le suivi. `null` si
 * la lecture échoue : le plafond doit refuser plutôt que sous-estimer.
 */
export async function readMonthlyUsage(
  access: Reader,
  monthStartIso: string,
): Promise<MonthlyUsage | null> {
  const read = await attempt("[ai] monthly usage", () =>
    access((tx) =>
      tx
        .selectFrom("ai_analyses")
        .select([
          sql<number>`coalesce(sum(estimated_cost_usd), 0)`.as("totalUsd"),
          sql<number>`count(*)`.as("analyses"),
          sql<number>`count(*) filter (where status = 'failed')`.as("failures"),
        ])
        .where("created_at", ">=", monthStartIso)
        .executeTakeFirstOrThrow(),
    ),
  );

  return read.ok && Number.isFinite(read.value.totalUsd) ? read.value : null;
}
