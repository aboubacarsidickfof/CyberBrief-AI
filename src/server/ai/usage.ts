import type { SupabaseClient } from "@supabase/supabase-js";

import type { AiAnalysisStatus, Database } from "@/types/database";

/**
 * Coût des analyses IA du mois, partagé par le plafond et le suivi.
 *
 * L'API Supabase borne le nombre de lignes par réponse (1 000 par défaut) : la
 * lecture se fait par pages, contrôlée par le total annoncé. Une lecture
 * incomplète retourne `null`, jamais une somme partielle : le plafond doit
 * refuser plutôt que sous-estimer.
 */

const PAGE_SIZE = 1000;

export type UsageRow = {
  /** `numeric` peut être sérialisé en texte. */
  estimated_cost_usd: number | string | null;
  status: AiAnalysisStatus;
};

export type MonthlyUsage = { totalUsd: number; analyses: number; failures: number };

type FetchUsagePage = (
  offset: number,
) => Promise<{ rows: UsageRow[]; total: number | null } | null>;

export async function summarizeUsage(fetchPage: FetchUsagePage): Promise<MonthlyUsage | null> {
  let totalUsd = 0;
  let failures = 0;
  let analyses = 0;

  for (;;) {
    const page = await fetchPage(analyses);

    if (!page || page.total === null) {
      return null;
    }

    for (const row of page.rows) {
      const value = Number(row.estimated_cost_usd ?? 0);
      totalUsd += Number.isFinite(value) && value > 0 ? value : 0;
      failures += row.status === "failed" ? 1 : 0;
    }

    analyses += page.rows.length;

    if (analyses >= page.total) {
      return { totalUsd: Math.round(totalUsd * 1_000_000) / 1_000_000, analyses, failures };
    }

    if (page.rows.length === 0) {
      return null;
    }
  }
}

export function readMonthlyUsage(
  supabase: SupabaseClient<Database>,
  monthStartIso: string,
): Promise<MonthlyUsage | null> {
  return summarizeUsage(async (offset) => {
    // Ordre croissant : une analyse ajoutée pendant la lecture se place à la fin.
    const { data, error, count } = await supabase
      .from("ai_analyses")
      .select("estimated_cost_usd, status", { count: "exact" })
      .gte("created_at", monthStartIso)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    return error ? null : { rows: data ?? [], total: count };
  });
}
