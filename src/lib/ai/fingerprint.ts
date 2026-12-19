import { createHash } from "node:crypto";

import type { AiAnalysisLevel } from "@/types/database";

/**
 * Empreintes et identifiants déterministes de la couche IA.
 *
 * L'empreinte d'analyse sert de clé de cache/déduplication : même source,
 * même contenu, même niveau, même modèle et même version de prompt ⇒ aucun
 * nouvel appel. Elle est stockée dans `ai_analyses.content.fingerprint`.
 */

const TRACKING_PARAMS = /^(?:utm_.+|fbclid|gclid|dclid|msclkid|mc_.+|ref|referrer)$/i;

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Normalise une URL source pour la déduplication (HTTPS, sans suivi). */
export function normalizeSourceUrl(value: string): string {
  try {
    const url = new URL(value);
    url.protocol = "https:";
    url.hash = "";
    url.hostname = url.hostname.toLowerCase();

    if (url.port === "443") {
      url.port = "";
    }

    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAMS.test(key)) {
        url.searchParams.delete(key);
      }
    }

    url.searchParams.sort();

    const normalized = url.toString();

    if (url.pathname === "/" && !url.search) {
      return normalized.replace(/\/$/, "");
    }

    return normalized;
  } catch {
    return value.trim();
  }
}

export function computeUrlHash(sourceUrl: string): string {
  return sha256Hex(normalizeSourceUrl(sourceUrl));
}

export function computeAnalysisFingerprint(input: {
  sourceUrl: string;
  originalTitle: string;
  originalSummary?: string | null;
  originalContent?: string | null;
  level: AiAnalysisLevel;
  model: string;
  promptVersion: string;
}): string {
  const normalized = [
    input.model.trim(),
    input.promptVersion.trim(),
    input.level,
    normalizeSourceUrl(input.sourceUrl),
    input.originalTitle.replace(/\s+/g, " ").trim(),
    (input.originalSummary ?? "").replace(/\s+/g, " ").trim(),
    (input.originalContent ?? "").replace(/\s+/g, " ").trim(),
  ].join("\n");

  return sha256Hex(normalized);
}

/** Slug d'article sûr, sans accent ni caractère hors `[a-z0-9-]`. */
export function slugifyTitle(value: string, maxLength = 60): string {
  const slug = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replace(/-+$/g, "");

  return slug.length > 0 ? slug : "article";
}

/** Slug unique : base lisible + empreinte courte, suffixe borné si collision. */
export function buildArticleSlug(title: string, fingerprint: string, attempt = 0): string {
  const base = slugifyTitle(title, 60);
  const suffix = fingerprint.slice(0, 8);
  const collisionSuffix = attempt > 0 ? `-${attempt + 1}` : "";

  return `${base}-${suffix}${collisionSuffix}`.slice(0, 80);
}

/** Premier jour du mois courant en UTC (pour le plafond mensuel). */
export function monthStartIso(date = new Date()): string {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString();
}
