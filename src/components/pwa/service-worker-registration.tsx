"use client";

import { useEffect } from "react";

import { listenToInstallEvents } from "@/lib/pwa/install-state";

/** En production seulement : en développement, il gênerait les rechargements. */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    listenToInstallEvents();

    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch(() => {
          // Navigation privée ou navigateur restreint : le site fonctionne sans.
        });
    }
  }, []);

  return null;
}
