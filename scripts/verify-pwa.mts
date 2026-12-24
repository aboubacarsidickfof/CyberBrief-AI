import { existsSync, readFileSync } from "node:fs";
import vm from "node:vm";

import { appManifest } from "../src/lib/pwa/manifest";
import { detectInstallPlatform } from "../src/lib/pwa/platform";
import { buildServiceWorker } from "../src/lib/pwa/service-worker";
import en from "../src/messages/en.json";
import fr from "../src/messages/fr.json";

/**
 * Vérification du site installable (Phase 10), sans réseau ni navigateur.
 *
 * Exécution : npm run verify:pwa
 */

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean): void {
  if (condition) {
    passed += 1;
  } else {
    failed += 1;
    console.error(`✗ ${name}`);
  }
}

// --- Manifeste et icônes ----------------------------------------------------------
{
  const data = appManifest;
  const icons = data.icons ?? [];
  check(
    "manifeste : installable",
    data.display === "standalone" && data.start_url === "/" && Boolean(data.name),
  );
  check(
    "manifeste : icônes 192, 512 et 512 adaptable",
    icons.some(({ sizes }) => sizes === "192x192") &&
      icons.some(({ sizes, purpose }) => sizes === "512x512" && purpose !== "maskable") &&
      icons.some(({ sizes, purpose }) => sizes === "512x512" && purpose === "maskable"),
  );
  check(
    "icônes : fichiers présents, à la taille annoncée",
    icons.every(({ src, sizes }) => {
      const path = `public${src}`;
      if (!existsSync(path)) return false;
      const png = readFileSync(path);
      return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}` === sizes;
    }),
  );
}

// --- Service worker ---------------------------------------------------------------
type FetchEventMock = {
  request: { mode: string; method: string; url: string };
  preloadResponse: Promise<unknown>;
  respondWith(response: Promise<Response>): void;
};

function startWorker(options: { language?: string; network: () => Promise<unknown> }) {
  const listeners = new Map<string, (event: unknown) => void>();
  const touched: string[] = [];
  const self = {
    addEventListener: (type: string, listener: (event: unknown) => void) =>
      listeners.set(type, listener),
    skipWaiting: async () => {},
    registration: { navigationPreload: { enable: async () => {} } },
  };
  vm.runInNewContext(buildServiceWorker({ fr, en }), {
    self,
    navigator: { language: options.language ?? "fr-FR" },
    fetch: options.network,
    Response,
    URL,
    caches: new Proxy({}, { get: (_target, key) => touched.push(String(key)) }),
  });

  return {
    touched,
    async open(url: string, values: { mode?: string; method?: string; preload?: unknown } = {}) {
      let answer: Promise<Response> | undefined;
      const event: FetchEventMock = {
        request: {
          mode: values.mode ?? "navigate",
          method: values.method ?? "GET",
          url: `https://site.test${url}`,
        },
        preloadResponse: Promise.resolve(values.preload),
        respondWith: (response) => {
          answer = response;
        },
      };
      listeners.get("fetch")?.(event);
      return answer;
    },
  };
}

const offline = async () => {
  throw new TypeError("Failed to fetch");
};
{
  const worker = startWorker({ network: offline });
  const french = await worker.open("/fr/actualites");
  const html = (await french?.text()) ?? "";
  check(
    "coupure : page de secours en français",
    french?.status === 503 && html.includes('lang="fr"') && html.includes(fr.offline.title),
  );
  check(
    "coupure : page autonome, avec un lien pour réessayer la même adresse",
    html.includes('<a href=""') && !/<(script|link|img)\b|url\(/.test(html),
  );
  check(
    "coupure : page de secours en anglais",
    ((await (await worker.open("/en/news"))?.text()) ?? "").includes(en.offline.title),
  );
  check(
    "coupure : sans langue dans l'adresse, celle du navigateur",
    (
      (await (await startWorker({ network: offline, language: "en-GB" }).open("/"))?.text()) ?? ""
    ).includes(en.offline.title) &&
      ((await (await worker.open("/"))?.text()) ?? "").includes(fr.offline.title),
  );
  check(
    "seules les ouvertures de page sont concernées",
    (await worker.open("/fr", { mode: "cors" })) === undefined &&
      (await worker.open("/fr", { method: "POST" })) === undefined,
  );
  check("aucun cache utilisé", worker.touched.length === 0);
}
{
  const page = new Response("page");
  check(
    "en ligne : réponse du site inchangée",
    (await startWorker({ network: async () => page }).open("/fr")) === page,
  );
  check(
    "en ligne : réponse préchargée réutilisée",
    (await startWorker({ network: offline }).open("/fr", { preload: page })) === page,
  );
  const error = new Response("erreur", { status: 500 });
  check(
    "erreur du site : jamais masquée",
    (await startWorker({ network: async () => error }).open("/fr")) === error,
  );
}
check(
  "page de secours : textes échappés",
  !buildServiceWorker({
    fr: { offline: { ...fr.offline, title: "<img src=x>" } },
    en,
  }).includes("<img src=x>"),
);

// --- Étapes d'installation ----------------------------------------------------------
{
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
  const cases: [string, number, string][] = [
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit Safari/604.1", 5, "ios"],
    [`${mac} (KHTML, like Gecko) Version/18.0 Safari/605.1.15`, 5, "ios"],
    [`${mac} (KHTML, like Gecko) Version/18.0 Safari/605.1.15`, 0, "macSafari"],
    [`${mac} (KHTML, like Gecko) Chrome/140.0 Safari/537.36`, 0, "desktop"],
    ["Mozilla/5.0 (Linux; Android 15) AppleWebKit Chrome/140.0 Mobile Safari/537.36", 5, "android"],
    ["Mozilla/5.0 (Windows NT 10.0) AppleWebKit Chrome/140.0 Safari/537.36 Edg/140", 0, "desktop"],
    ["Mozilla/5.0 (Windows NT 10.0; rv:140.0) Gecko/20100101 Firefox/140.0", 0, "other"],
  ];
  for (const [userAgent, touchPoints, expected] of cases) {
    check(
      `étapes : ${expected} (${userAgent.slice(13, 40)}, ${touchPoints})`,
      detectInstallPlatform(userAgent, touchPoints) === expected,
    );
  }
}

console.log(`${passed}/${passed + failed} contrôles réussis (site installable, mocks uniquement)`);
process.exit(failed === 0 ? 0 : 1);
