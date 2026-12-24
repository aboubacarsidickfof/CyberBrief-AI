import { getDictionary } from "@/lib/i18n/dictionaries";
import { buildServiceWorker } from "@/lib/pwa/service-worker";

/** Préparé au build. Toujours revérifié par le navigateur, pour suivre les mises en ligne. */
export function GET() {
  return new Response(buildServiceWorker({ fr: getDictionary("fr"), en: getDictionary("en") }), {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}
