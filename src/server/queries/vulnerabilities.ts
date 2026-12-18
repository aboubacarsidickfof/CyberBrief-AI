import "server-only";

import {
  toAffectedProducts,
  toCvssScore,
  toStringList,
  toLinkList,
  type LinkItem,
} from "@/lib/content/structure";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { CveSeverity } from "@/types/database";

/**
 * Requêtes du centre de vulnérabilités (données réelles NVD / CISA / éditeurs
 * ingérées ultérieurement ; aucune donnée n'est fabriquée ici). La lecture est
 * publique via la RLS ; l'écriture reste réservée aux administrateurs.
 */

export type VulnerabilitySummary = {
  cveId: string;
  title: string | null;
  description: string;
  cvssScore: number | null;
  severity: CveSeverity | null;
  exploitedInWild: boolean;
  publishedAt: string | null;
  lastModifiedAt: string | null;
};

export type VulnerabilityDetail = VulnerabilitySummary & {
  cvssVector: string | null;
  affectedProducts: string[];
  affectedVersions: string[];
  remediation: string | null;
  patches: LinkItem[];
  officialSources: LinkItem[];
  updatedAt: string | null;
};

export type VulnerabilityListParams = {
  severity?: CveSeverity;
  exploited?: boolean;
  /** Recherche plein texte sur les produits concernés (`affected_products`). */
  product?: string;
  sort?: "recent" | "oldest";
  from?: string;
  to?: string;
  page: number;
  limit: number;
};

export type VulnerabilityListResult =
  | {
      status: "ok";
      vulnerabilities: VulnerabilitySummary[];
      total: number;
      page: number;
      pageSize: number;
      totalPages: number;
    }
  | { status: "unavailable" };

export type VulnerabilityDetailResult =
  | { status: "ok"; vulnerability: VulnerabilityDetail }
  | { status: "not_found" }
  | { status: "unavailable" };

const LIST_SELECT =
  "cve_id, title, description, cvss_score, severity, exploited_in_wild, published_at, last_modified_at";

const DETAIL_SELECT =
  "cve_id, title, description, cvss_score, cvss_vector, severity, exploited_in_wild, affected_products, affected_versions, remediation, patches, official_sources, published_at, last_modified_at, updated_at";

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function cleanOptionalText(value: unknown, maxLength = 4000): string | null {
  const text = asString(value)?.trim();
  return text ? text.slice(0, maxLength) : null;
}

function asSeverity(value: unknown): CveSeverity | null {
  return value === "none" ||
    value === "low" ||
    value === "medium" ||
    value === "high" ||
    value === "critical"
    ? value
    : null;
}

function toSummary(row: Record<string, unknown>): VulnerabilitySummary | null {
  const cveId = asString(row.cve_id);
  const description = cleanOptionalText(row.description);

  if (!cveId || !description) {
    return null;
  }

  return {
    cveId,
    title: cleanOptionalText(row.title, 300),
    description,
    cvssScore:
      row.cvss_score === null || row.cvss_score === undefined ? null : toCvssScore(row.cvss_score),
    severity: asSeverity(row.severity),
    exploitedInWild: row.exploited_in_wild === true,
    publishedAt: asString(row.published_at),
    lastModifiedAt: asString(row.last_modified_at),
  };
}

function toDetail(row: Record<string, unknown>): VulnerabilityDetail | null {
  const summary = toSummary(row);

  if (!summary) {
    return null;
  }

  const cvssVector = cleanOptionalText(row.cvss_vector, 200);

  return {
    ...summary,
    cvssVector: cvssVector && /^CVSS:[345]\.[0-9]+\//.test(cvssVector) ? cvssVector : null,
    affectedProducts: toAffectedProducts(row.affected_products),
    affectedVersions: toStringList(row.affected_versions, 30),
    remediation: cleanOptionalText(row.remediation, 4000),
    patches: toLinkList(row.patches, 20),
    officialSources: toLinkList(row.official_sources, 20),
    updatedAt: asString(row.updated_at),
  };
}

/** Liste paginée et filtrable des vulnérabilités. */
export async function getVulnerabilityList(
  params: VulnerabilityListParams,
): Promise<VulnerabilityListResult> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return { status: "unavailable" };
  }

  const page = Math.max(1, params.page);
  const limit = Math.max(1, Math.min(50, params.limit));

  try {
    let query = supabase.from("vulnerabilities").select(LIST_SELECT, { count: "exact" });

    if (params.severity) {
      query = query.eq("severity", params.severity);
    }

    if (params.exploited !== undefined) {
      query = query.eq("exploited_in_wild", params.exploited);
    }

    if (params.product) {
      // Recherche plein texte (config `simple`) sur le champ jsonb, converti en texte par PostgREST.
      query = query.textSearch("affected_products", params.product, {
        type: "websearch",
        config: "simple",
      });
    }

    if (params.from) {
      query = query.gte("published_at", params.from);
    }

    if (params.to) {
      query = query.lte("published_at", params.to);
    }

    const ascending = params.sort === "oldest";
    const rangeStart = (page - 1) * limit;

    const { data, error, count } = await query
      .order("published_at", { ascending, nullsFirst: false })
      .order("cve_id", { ascending: true })
      .range(rangeStart, rangeStart + limit - 1);

    if (error) {
      console.error("[vulnerabilities] list query failed", { code: error.code });
      return { status: "unavailable" };
    }

    const vulnerabilities = (Array.isArray(data) ? data : [])
      .map((row) => toSummary(asRecord(row) ?? {}))
      .filter((item): item is VulnerabilitySummary => item !== null);
    const total = typeof count === "number" ? count : vulnerabilities.length;

    return {
      status: "ok",
      vulnerabilities,
      total,
      page,
      pageSize: limit,
      totalPages: total > 0 ? Math.ceil(total / limit) : 0,
    };
  } catch (error) {
    console.error(
      "[vulnerabilities] list query threw",
      error instanceof Error ? error.message : "unknown",
    );
    return { status: "unavailable" };
  }
}

/** Fiche d'une vulnérabilité par identifiant CVE normalisé. */
export async function getVulnerabilityByCveId(cveId: string): Promise<VulnerabilityDetailResult> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return { status: "unavailable" };
  }

  try {
    const { data, error } = await supabase
      .from("vulnerabilities")
      .select(DETAIL_SELECT)
      .eq("cve_id", cveId)
      .maybeSingle();

    if (error) {
      console.error("[vulnerabilities] detail query failed", { code: error.code });
      return { status: "unavailable" };
    }

    if (!data) {
      return { status: "not_found" };
    }

    const vulnerability = toDetail(asRecord(data) ?? {});

    if (!vulnerability) {
      return { status: "not_found" };
    }

    return { status: "ok", vulnerability };
  } catch (error) {
    console.error(
      "[vulnerabilities] detail query threw",
      error instanceof Error ? error.message : "unknown",
    );
    return { status: "unavailable" };
  }
}
