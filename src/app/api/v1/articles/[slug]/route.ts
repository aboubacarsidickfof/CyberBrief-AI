import { connection } from "next/server";
import type { NextRequest } from "next/server";

import {
  apiJson,
  apiNotFound,
  apiServiceUnavailable,
  apiValidationError,
} from "@/lib/api/response";
import { serializeArticleDetail } from "@/lib/api/serializers";
import { getCurrentUser } from "@/lib/auth/dal";
import {
  articleDetailQuerySchema,
  isValidContentSlug,
  safeParseQuery,
} from "@/lib/validation/content";
import { getArticleBySlug } from "@/server/queries/news";
import { limitReadApi } from "@/server/security/limits";
import type { UserRole } from "@/types/database";

type RouteContext = {
  params: Promise<{ slug: string }>;
};

const DEEP_ANALYSIS_ROLES: readonly UserRole[] = ["pro", "business", "admin"];

/**
 * GET /api/v1/articles/:slug
 *
 * Fiche complète d'un article publié dans la langue demandée (défaut `fr`).
 * L'analyse approfondie n'est renvoyée que pour les rôles Pro, Business et
 * Admin ; sinon `deepAnalysis` vaut `null` et `deepAnalysisLocked` vaut `true`
 * lorsqu'une analyse existe.
 */
export async function GET(request: NextRequest, context: RouteContext) {
  await connection();

  const limited = await limitReadApi();

  if (limited) {
    return limited;
  }

  const { slug } = await context.params;

  if (!isValidContentSlug(slug)) {
    return apiNotFound();
  }

  const parsed = safeParseQuery(articleDetailQuerySchema, request.nextUrl.searchParams);

  if (!parsed.success) {
    return apiValidationError(parsed.issues);
  }

  const locale = parsed.data.locale ?? "fr";
  const user = await getCurrentUser();
  const includeDeepAnalysis = user ? DEEP_ANALYSIS_ROLES.includes(user.role) : false;

  const result = await getArticleBySlug({
    slug,
    locale,
    includeDeepAnalysis,
  });

  if (result.status === "not_found") {
    return apiNotFound();
  }

  if (result.status === "unavailable") {
    return apiServiceUnavailable();
  }

  return apiJson({
    data: serializeArticleDetail(result.article, locale),
    meta: {
      locale,
    },
  });
}
