import { connection } from "next/server";
import type { NextRequest } from "next/server";

import { apiJson, apiServiceUnavailable, apiValidationError } from "@/lib/api/response";
import { serializeVulnerabilitySummary } from "@/lib/api/serializers";
import { safeParseQuery, vulnerabilityListQuerySchema } from "@/lib/validation/content";
import { getVulnerabilityList } from "@/server/queries/vulnerabilities";
import { limitReadApi } from "@/server/security/limits";

/**
 * GET /api/v1/vulnerabilities
 *
 * Liste paginée et filtrable des vulnérabilités publiées. Les paramètres sont
 * validés strictement (400 en cas de valeur invalide).
 */
export async function GET(request: NextRequest) {
  await connection();

  const limited = await limitReadApi();

  if (limited) {
    return limited;
  }

  const parsed = safeParseQuery(vulnerabilityListQuerySchema, request.nextUrl.searchParams);

  if (!parsed.success) {
    return apiValidationError(parsed.issues);
  }

  const query = parsed.data;
  const result = await getVulnerabilityList({
    ...(query.severity ? { severity: query.severity } : {}),
    ...(query.exploited !== undefined ? { exploited: query.exploited } : {}),
    ...(query.product ? { product: query.product } : {}),
    sort: query.sort,
    ...(query.from ? { from: query.from } : {}),
    ...(query.to ? { to: query.to } : {}),
    page: query.page,
    limit: query.limit,
  });

  if (result.status === "unavailable") {
    return apiServiceUnavailable();
  }

  return apiJson({
    data: result.vulnerabilities.map(serializeVulnerabilitySummary),
    pagination: {
      page: result.page,
      limit: result.pageSize,
      total: result.total,
      totalPages: result.totalPages,
    },
  });
}
