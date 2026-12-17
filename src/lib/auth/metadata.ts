import type { Metadata } from "next";

/** Métadonnées des pages privées : jamais indexées par les moteurs de recherche. */
export function privatePageMetadata(title: string, description?: string): Metadata {
  return {
    title,
    ...(description ? { description } : {}),
    robots: {
      index: false,
      follow: false,
    },
  };
}
