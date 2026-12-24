import { connection } from "next/server";

import { apiJson, apiNotFound, apiServiceUnavailable } from "@/lib/api/response";
import { serializeVulnerabilityDetail } from "@/lib/api/serializers";
import { normalizeCveId } from "@/lib/validation/content";
import { getVulnerabilityByCveId } from "@/server/queries/vulnerabilities";
import { limitReadApi } from "@/server/security/limits";

type RouteContext = {
  params: Promise<{ cveId: string }>;
};

/**
 * GET /api/v1/vulnerabilities/:cveId
 *
 * Fiche complète d'une vulnérabilité publiée. L'identifiant CVE est normalisé
 * (majuscules) ; un identifiant invalide ou inconnu renvoie 404.
 */
export async function GET(_request: Request, context: RouteContext) {
  await connection();

  const limited = await limitReadApi();

  if (limited) {
    return limited;
  }

  const { cveId: rawCveId } = await context.params;
  const cveId = normalizeCveId(rawCveId);

  if (!cveId) {
    return apiNotFound();
  }

  const result = await getVulnerabilityByCveId(cveId);

  if (result.status === "not_found") {
    return apiNotFound();
  }

  if (result.status === "unavailable") {
    return apiServiceUnavailable();
  }

  return apiJson({
    data: serializeVulnerabilityDetail(result.vulnerability),
  });
}
