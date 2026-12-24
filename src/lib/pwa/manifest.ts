import type { MetadataRoute } from "next";

import fr from "@/messages/fr.json";

/** `start_url` : le proxy envoie ensuite vers la langue du lecteur. */
export const appManifest: MetadataRoute.Manifest = {
  id: "/",
  name: "CyberBrief AI",
  short_name: "CyberBrief",
  description: fr.metadata.description,
  lang: "fr",
  start_url: "/",
  scope: "/",
  display: "standalone",
  background_color: "#04070f",
  theme_color: "#04070f",
  icons: [
    { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    {
      src: "/icons/icon-maskable-512.png",
      sizes: "512x512",
      type: "image/png",
      purpose: "maskable",
    },
  ],
};
