import type { MetadataRoute } from "next";

import { absoluteUrl } from "@/lib/site";

/** Les pages privées portent déjà `noindex` ; les bloquer ici le masquerait. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
