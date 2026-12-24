import { connection } from "next/server";
import type { NextRequest } from "next/server";

import { apiJson, apiServiceUnavailable, apiValidationError } from "@/lib/api/response";
import { serializeCategory } from "@/lib/api/serializers";
import { categoryListQuerySchema, safeParseQuery } from "@/lib/validation/content";
import { getCategoryList } from "@/server/queries/categories";
import { limitReadApi } from "@/server/security/limits";

/**
 * GET /api/v1/categories
 *
 * Catégories éditoriales actives, traduites dans la langue demandée (défaut `fr`).
 */
export async function GET(request: NextRequest) {
  await connection();

  const limited = await limitReadApi();

  if (limited) {
    return limited;
  }

  const parsed = safeParseQuery(categoryListQuerySchema, request.nextUrl.searchParams);

  if (!parsed.success) {
    return apiValidationError(parsed.issues);
  }

  const locale = parsed.data.locale ?? "fr";
  const result = await getCategoryList(locale);

  if (result.status === "unavailable") {
    return apiServiceUnavailable();
  }

  return apiJson({
    data: result.categories.map(serializeCategory),
    meta: {
      locale,
    },
  });
}
