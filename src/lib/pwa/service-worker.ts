import { escapeHtml } from "@/lib/html";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";

type OfflineCopy = Pick<Dictionary, "offline">;

/** Page autonome : ni script, ni image, ni police à charger. */
function buildOfflinePage(locale: Locale, { offline }: OfflineCopy): string {
  return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#04070f">
<title>${escapeHtml(offline.title)} · CyberBrief AI</title>
<style>
:root{color-scheme:dark}
body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;background:#04070f;color:#f1f5ff;font-family:system-ui,sans-serif;line-height:1.6;text-align:center}
main{max-width:28rem;padding:2rem}
.brand{font-size:.8rem;font-weight:600;letter-spacing:.18em;text-transform:uppercase;color:#7ba0ff}
h1{margin:2rem 0 .75rem;font-size:1.9rem;line-height:1.2}
p{margin:0;color:#93a4c8}
a{display:inline-block;margin-top:2rem;padding:.75rem 1.5rem;border-radius:999px;background:#2459e6;color:#fff;font-weight:500;text-decoration:none}
a:focus-visible{outline:2px solid #7ba0ff;outline-offset:3px}
</style>
</head>
<body>
<main>
<p class="brand">CyberBrief AI</p>
<h1>${escapeHtml(offline.title)}</h1>
<p>${escapeHtml(offline.text)}</p>
<a href="">${escapeHtml(offline.retry)}</a>
</main>
</body>
</html>`;
}

/**
 * Code du service worker, servi sur `/sw.js`.
 *
 * Il remplace l'erreur du navigateur quand une page ne peut pas être jointe, et
 * affiche les notifications reçues. Aucun cache, volontairement : une page peut contenir des données
 * de compte ou un article corrigé depuis.
 */
export function buildServiceWorker(dictionaries: Record<Locale, OfflineCopy>): string {
  const pages = {
    fr: buildOfflinePage("fr", dictionaries.fr),
    en: buildOfflinePage("en", dictionaries.en),
  };

  return `"use strict";

const PAGES = ${JSON.stringify(pages)};

function offlineResponse(url) {
  const segment = new URL(url).pathname.split("/")[1];
  const locale =
    segment === "fr" || segment === "en"
      ? segment
      : navigator.language.toLowerCase().startsWith("en")
        ? "en"
        : "fr";
  return new Response(PAGES[locale], {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function openPage(event) {
  try {
    return (await event.preloadResponse) || (await fetch(event.request));
  } catch {
    return offlineResponse(event.request.url);
  }
}

self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));

// Le navigateur demande la page sans attendre le démarrage de ce script.
self.addEventListener("activate", (event) => {
  if (self.registration.navigationPreload) {
    event.waitUntil(self.registration.navigationPreload.enable());
  }
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode === "navigate" && event.request.method === "GET") {
    event.respondWith(openPage(event));
  }
});

function readMessage(event) {
  try {
    return event.data.json();
  } catch {
    // Les navigateurs exigent une notification pour chaque message reçu.
    return { title: "CyberBrief AI" };
  }
}

self.addEventListener("push", (event) => {
  const { title, body, tag, lang, url } = readMessage(event);
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      lang,
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      data: { url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { origin } = self.location;
  const target = new URL(event.notification.data?.url ?? "/", origin);
  event.waitUntil(self.clients.openWindow(target.origin === origin ? target.href : origin + "/"));
});
`;
}
