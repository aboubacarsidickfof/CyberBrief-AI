import packageJson from "../../package.json";

import { getClientEnv } from "@/lib/env";

/** Métadonnées statiques de la plateforme. */
export const siteConfig = {
  name: "CyberBrief AI",
  slogan: "Cyber Intelligence. Simplified.",
  version: packageJson.version,
} as const;

/** URL publique du site, sans slash final (ex. « https://cyberbrief.ai »). */
export function getSiteUrl(): string {
  return getClientEnv().NEXT_PUBLIC_APP_URL;
}

/** Construit une URL absolue à partir d'un chemin interne. */
export function absoluteUrl(path = "/"): string {
  const base = getSiteUrl();
  if (path === "/") {
    return base;
  }
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}
