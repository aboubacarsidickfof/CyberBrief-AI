import { articlePath } from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import type { ArticleCard, ArticleCategory, ArticleDetail } from "@/server/queries/news";
import type { CategorySummary } from "@/server/queries/categories";
import type { VulnerabilityDetail, VulnerabilitySummary } from "@/server/queries/vulnerabilities";

/**
 * Sérialisation des objets de contenu pour l'API publique `/api/v1`.
 *
 * Seuls les champs publics et validés sont exposés (jamais `validated_by`,
 * `created_by`, `search_vector`, ni les colonnes masquées des sources).
 * Les URL sont relatives au site (chemins localisés) ; les clients les
 * résolvent avec l'URL de base de l'API.
 */

export type ApiCategory = {
  slug: string;
  name: string;
  icon: string | null;
  color: string | null;
  description: string | null;
};

export function serializeCategory(category: CategorySummary): ApiCategory {
  return {
    slug: category.slug,
    name: category.name,
    icon: category.icon,
    color: category.color,
    description: category.description,
  };
}

function serializeArticleCategories(categories: ArticleCategory[]) {
  return categories.map((category) => ({
    slug: category.slug,
    name: category.name,
    icon: category.icon,
  }));
}

export function serializeArticleCard(article: ArticleCard, locale: Locale) {
  return {
    id: article.id,
    slug: article.slug,
    path: articlePath(locale, article.slug),
    title: article.title,
    summary: article.summary,
    criticality: article.criticality,
    isFeatured: article.isFeatured,
    isPremium: article.isPremium,
    originalLocale: article.originalLocale,
    contentLocale: article.contentLocale,
    isFallback: article.isFallback,
    imageUrl: article.imageUrl,
    source: article.sourceName ? { name: article.sourceName, url: article.sourceUrl } : null,
    categories: serializeArticleCategories(article.categories),
    publishedAt: article.publishedAt,
  };
}

export function serializeArticleDetail(article: ArticleDetail, locale: Locale) {
  return {
    id: article.id,
    slug: article.slug,
    path: articlePath(locale, article.slug),
    title: article.title,
    summary: article.summary,
    criticality: article.criticality,
    isFeatured: article.isFeatured,
    isPremium: article.isPremium,
    originalLocale: article.originalLocale,
    contentLocale: article.contentLocale,
    isFallback: article.isFallback,
    availableLocales: article.availableLocales,
    imageUrl: article.imageUrl,
    imageCredit: article.imageCredit,
    source: article.sourceName ? { name: article.sourceName, url: article.sourceUrl } : null,
    categories: serializeArticleCategories(article.categories),
    technicalAnalysis: article.technicalAnalysis,
    deepAnalysis: article.deepAnalysis,
    deepAnalysisLocked: article.deepAnalysisLocked,
    confirmedFacts: article.confirmedFacts,
    hypotheses: article.hypotheses,
    potentialImpacts: article.potentialImpacts,
    affectedAudiences: article.affectedAudiences,
    defensiveRecommendations: article.defensiveRecommendations,
    glossary: article.glossary,
    references: article.references,
    readingMinutes: article.readingMinutes,
    publishedAt: article.publishedAt,
    updatedAt: article.updatedAt,
  };
}

export function serializeVulnerabilitySummary(vulnerability: VulnerabilitySummary) {
  return {
    cveId: vulnerability.cveId,
    title: vulnerability.title,
    description: vulnerability.description,
    cvssScore: vulnerability.cvssScore,
    severity: vulnerability.severity,
    exploitedInWild: vulnerability.exploitedInWild,
    publishedAt: vulnerability.publishedAt,
    lastModifiedAt: vulnerability.lastModifiedAt,
  };
}

export function serializeVulnerabilityDetail(vulnerability: VulnerabilityDetail) {
  return {
    ...serializeVulnerabilitySummary(vulnerability),
    cvssVector: vulnerability.cvssVector,
    affectedProducts: vulnerability.affectedProducts,
    affectedVersions: vulnerability.affectedVersions,
    remediation: vulnerability.remediation,
    patches: vulnerability.patches,
    officialSources: vulnerability.officialSources,
    updatedAt: vulnerability.updatedAt,
  };
}
