import { connection } from "next/server";
import type { NextRequest } from "next/server";

import { apiJson, apiServiceUnavailable, apiValidationError } from "@/lib/api/response";
import { serializeArticleCard } from "@/lib/api/serializers";
import { safeParseQuery, articleListQuerySchema } from "@/lib/validation/content";
import { getArticleList } from "@/server/queries/news";
import { limitReadApi } from "@/server/security/limits";

/**
 * GET /api/v1/articles
 *
 * Liste paginée des articles publiés, localisés. Les filtres et la pagination
 * sont validés strictement (400 en cas de paramètre invalide). La visibilité
 * Premium et la RLS s'appliquent selon la session courante.
 */
export async function GET(request: NextRequest) {
  await connection();

  const limited = await limitReadApi();

  if (limited) {
    return limited;
  }

  const parsed = safeParseQuery(articleListQuerySchema, request.nextUrl.searchParams);

  if (!parsed.success) {
    return apiValidationError(parsed.issues);
  }

  const query = parsed.data;
  const result = await getArticleList({
    locale: query.locale,
    ...(query.category ? { category: query.category } : {}),
    ...(query.criticality ? { criticality: query.criticality } : {}),
    ...(query.q ? { q: query.q } : {}),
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
    data: result.articles.map((article) => serializeArticleCard(article, query.locale)),
    pagination: {
      page: result.page,
      limit: result.pageSize,
      total: result.total,
      totalPages: result.totalPages,
    },
    meta: {
      locale: query.locale,
    },
  });
}
