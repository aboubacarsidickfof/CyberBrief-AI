"use client";

import { useEffect } from "react";

import { listenToInstallEvents } from "@/lib/pwa/install-state";
import { registerServiceWorker } from "@/lib/pwa/register";

/** En production seulement : en développement, il gênerait les rechargements. */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    listenToInstallEvents();

    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      registerServiceWorker().catch(() => {
        // Navigation privée ou navigateur restreint : le site fonctionne sans.
      });
    }
  }, []);

  return null;
}
