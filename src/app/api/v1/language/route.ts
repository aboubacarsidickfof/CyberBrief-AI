import { switchLocaleHref } from "@/lib/content/paths";
import { defaultLocale, isLocale } from "@/lib/i18n/config";

/**
 * GET /api/v1/language?lang=fr|en
 *
 * Repli du sélecteur de langue tant que la page n'est pas hydratée, ou sans
 * JavaScript : la page d'origine est lue dans l'en-tête `Referer`. Seuls son
 * chemin et ses paramètres servent, donc la redirection reste sur le site.
 */
export function GET(request: Request): Response {
  const lang = new URL(request.url).searchParams.get("lang") ?? "";
  const referer = request.headers.get("referer") ?? "";
  const origin = URL.canParse(referer) ? new URL(referer) : null;

  return new Response(null, {
    status: 307,
    headers: {
      Location: switchLocaleHref(
        origin?.pathname ?? "/",
        origin?.search ?? "",
        isLocale(lang) ? lang : defaultLocale,
      ),
      "Cache-Control": "no-store",
    },
  });
}
