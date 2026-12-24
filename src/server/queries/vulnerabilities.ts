import "server-only";

import { sql, type SqlBool } from "kysely";

import {
  toAffectedProducts,
  toCvssScore,
  toStringList,
  toLinkList,
  type LinkItem,
} from "@/lib/content/structure";
import { attempt } from "@/server/db/attempt";
import { getReader } from "@/server/db/reader";
import type { CveSeverity, VulnerabilityRow } from "@/types/database";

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

const SUMMARY_FIELDS = [
  "cve_id",
  "title",
  "description",
  "cvss_score",
  "severity",
  "exploited_in_wild",
  "published_at",
  "last_modified_at",
] as const satisfies readonly (keyof VulnerabilityRow)[];

const DETAIL_FIELDS = [
  ...SUMMARY_FIELDS,
  "cvss_vector",
  "affected_products",
  "affected_versions",
  "remediation",
  "patches",
  "official_sources",
  "updated_at",
] as const satisfies readonly (keyof VulnerabilityRow)[];

const cleanText = (value: string | null, maxLength = 4000): string | null =>
  value?.trim().slice(0, maxLength) || null;

function toSummary(
  row: Pick<VulnerabilityRow, (typeof SUMMARY_FIELDS)[number]>,
): VulnerabilitySummary {
  return {
    cveId: row.cve_id,
    title: cleanText(row.title, 300),
    description: cleanText(row.description) ?? "",
    cvssScore: row.cvss_score === null ? null : toCvssScore(row.cvss_score),
    severity: row.severity,
    exploitedInWild: row.exploited_in_wild,
    publishedAt: row.published_at,
    lastModifiedAt: row.last_modified_at,
  };
}

function toDetail(
  row: Pick<VulnerabilityRow, (typeof DETAIL_FIELDS)[number]>,
): VulnerabilityDetail {
  const cvssVector = cleanText(row.cvss_vector, 200);

  return {
    ...toSummary(row),
    cvssVector: cvssVector && /^CVSS:[345]\.[0-9]+\//.test(cvssVector) ? cvssVector : null,
    affectedProducts: toAffectedProducts(row.affected_products),
    affectedVersions: toStringList(row.affected_versions, 30),
    remediation: cleanText(row.remediation),
    patches: toLinkList(row.patches, 20),
    officialSources: toLinkList(row.official_sources, 20),
    updatedAt: row.updated_at,
  };
}

/** Liste paginée et filtrable des vulnérabilités. */
export async function getVulnerabilityList(
  params: VulnerabilityListParams,
): Promise<VulnerabilityListResult> {
  const reader = await getReader();

  if (!reader) {
    return { status: "unavailable" };
  }

  const page = Math.max(1, params.page);
  const limit = Math.max(1, Math.min(50, params.limit));
  const read = await attempt("[vulnerabilities] list query", () =>
    reader(async (tx) => {
      let query = tx.selectFrom("vulnerabilities");

      if (params.severity) {
        query = query.where("severity", "=", params.severity);
      }

      if (params.exploited !== undefined) {
        query = query.where("exploited_in_wild", "=", params.exploited);
      }

      if (params.product) {
        query = query.where(
          sql<SqlBool>`to_tsvector('simple', affected_products)
            @@ websearch_to_tsquery('simple', ${params.product})`,
        );
      }

      if (params.from) {
        query = query.where("published_at", ">=", params.from);
      }

      if (params.to) {
        query = query.where("published_at", "<=", params.to);
      }

      const { total } = await query
        .select((eb) => eb.fn.countAll<number>().as("total"))
        .executeTakeFirstOrThrow();
      const rows = await query
        .select(SUMMARY_FIELDS)
        .orderBy("published_at", (order) =>
          (params.sort === "oldest" ? order.asc() : order.desc()).nullsLast(),
        )
        .orderBy("cve_id")
        .limit(limit)
        .offset((page - 1) * limit)
        .execute();

      return { total, rows };
    }),
  );

  if (!read.ok) {
    return { status: "unavailable" };
  }

  const { total, rows } = read.value;

  return {
    status: "ok",
    vulnerabilities: rows.map(toSummary),
    total,
    page,
    pageSize: limit,
    totalPages: Math.ceil(total / limit),
  };
}

/** Fiche d'une vulnérabilité par identifiant CVE normalisé. */
export async function getVulnerabilityByCveId(cveId: string): Promise<VulnerabilityDetailResult> {
  const reader = await getReader();

  if (!reader) {
    return { status: "unavailable" };
  }

  const read = await attempt("[vulnerabilities] detail query", () =>
    reader((tx) =>
      tx
        .selectFrom("vulnerabilities")
        .select(DETAIL_FIELDS)
        .where("cve_id", "=", cveId)
        .executeTakeFirst(),
    ),
  );

  if (!read.ok) {
    return { status: "unavailable" };
  }

  return read.value
    ? { status: "ok", vulnerability: toDetail(read.value) }
    : { status: "not_found" };
}
