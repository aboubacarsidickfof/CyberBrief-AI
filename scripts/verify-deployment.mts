import robotsFile from "../src/app/robots";
import { buildSitemap } from "../src/lib/sitemap";
import { deploymentIssues } from "./check-deployment.mjs";

/**
 * Vérification de la mise en ligne (Phase 12), sans réseau : garde-fou de la
 * configuration, plan du site et `robots.txt`.
 *
 * Exécution : npm run verify:deployment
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

// --- Configuration de production ---------------------------------------------------

const DATABASE_URL = "postgresql://site:mdp@db.exemple.test/cyberbrief?sslmode=verify-full";
const READY = {
  NEXT_PUBLIC_APP_URL: "https://exemple.test",
  DATABASE_URL,
  AUTH_SECRET: "x".repeat(43),
};
const errorsWith = (changes: Record<string, string | undefined>) =>
  deploymentIssues({ ...READY, ...changes }).errors;
const warningsWith = (changes: Record<string, string | undefined>) =>
  deploymentIssues({ ...READY, ...changes }).warnings;
const blocks = (changes: Record<string, string | undefined>, name: string) =>
  errorsWith(changes).some((issue) => issue.includes(name));

check("configuration minimale acceptée", errorsWith({}).length === 0);
check(
  "adresse du site absente, locale, non sécurisée ou avec un chemin : refusée",
  [undefined, "", "http://localhost:3000", "https://localhost", "http://exemple.test", "exemple"]
    .concat("https://exemple.test/fr")
    .every((value) => blocks({ NEXT_PUBLIC_APP_URL: value }, "NEXT_PUBLIC_APP_URL")),
);
check(
  "base absente, locale, d'un autre type ou sans chiffrement vérifié : refusée",
  [
    " ",
    "postgresql://site:mdp@localhost/cyberbrief?sslmode=verify-full",
    DATABASE_URL.replace("postgresql:", "https:"),
    DATABASE_URL.replace("?sslmode=verify-full", ""),
    DATABASE_URL.replace("verify-full", "disable"),
  ].every((value) => blocks({ DATABASE_URL: value }, "DATABASE_URL")),
);
check(
  "serveur personnel : base acceptée sans chiffrement sur le réseau privé de Docker seulement",
  errorsWith({
    DATABASE_URL: "postgresql://site:mdp@base:5432/cyberbrief",
    DATABASE_PRIVATE_NETWORK: "1",
  }).length === 0 &&
    blocks({ DATABASE_URL: "postgresql://site:mdp@base:5432/cyberbrief" }, "DATABASE_URL") &&
    [
      "postgresql://site:mdp@db.exemple.test/cyberbrief",
      "postgresql://site:mdp@203.0.113.7/cyberbrief",
      "postgresql://site:mdp@[2001:db8::7]/cyberbrief",
      "postgresql://site:mdp@localhost/cyberbrief",
      "postgresql://postgres:mdp@base:5432/cyberbrief",
    ].every((value) =>
      blocks({ DATABASE_URL: value, DATABASE_PRIVATE_NETWORK: "1" }, "DATABASE_URL"),
    ),
);
check(
  "compte administrateur de la base : refusé",
  blocks({ DATABASE_URL: DATABASE_URL.replace("site:", "postgres:") }, "DATABASE_URL") &&
    blocks({ DATABASE_ADMIN_URL: DATABASE_URL }, "DATABASE_ADMIN_URL"),
);
check(
  "clé des sessions absente ou trop courte : refusée",
  blocks({ AUTH_SECRET: undefined }, "AUTH_SECRET") &&
    blocks({ AUTH_SECRET: "court" }, "AUTH_SECRET"),
);
check(
  "sans Resend : inscriptions fermées, signalé",
  warningsWith({}).some((issue) => issue.includes("Resend") && issue.includes("inscription")),
);
check(
  "clé secrète dans une variable publique : refusée",
  blocks({ NEXT_PUBLIC_BASE: DATABASE_URL }, "NEXT_PUBLIC_BASE") &&
    blocks({ NEXT_PUBLIC_AUTRE: "sk_live_x" }, "NEXT_PUBLIC_AUTRE"),
);
check(
  "service à moitié configuré : refusé",
  blocks({ STRIPE_SECRET_KEY: "sk_live_x" }, "STRIPE_WEBHOOK_SECRET") &&
    blocks({ RESEND_API_KEY: "re_x" }, "EMAIL_FROM") &&
    blocks({ VAPID_PUBLIC_KEY: "x" }, "VAPID_PRIVATE_KEY"),
);
check(
  "Ollama local : refusé en ligne",
  blocks({ AI_PROVIDER: "ollama" }, "AI_PROVIDER") &&
    errorsWith({ AI_PROVIDER: "ollama", OLLAMA_BASE_URL: "https://ia.exemple.test" }).length === 0,
);
check(
  "secret d'automatisation trop court : refusé",
  blocks({ AUTOMATION_WEBHOOK_SECRET: "court" }, "AUTOMATION_WEBHOOK_SECRET"),
);
check(
  "Stripe en mode test : signalé sans bloquer",
  (() => {
    const stripe = {
      STRIPE_SECRET_KEY: "sk_test_x",
      STRIPE_WEBHOOK_SECRET: "whsec_x",
      STRIPE_PRO_PRODUCT_ID: "prod_x",
    };
    return (
      errorsWith(stripe).length === 0 &&
      warningsWith(stripe).some((issue) => issue.includes("mode test"))
    );
  })(),
);
check(
  "fonctions absentes : annoncées",
  ["Stripe", "Resend", "VAPID", "OPENAI_API_KEY", "AUTOMATION_WEBHOOK_SECRET"].every((name) =>
    warningsWith({}).some((issue) => issue.includes(name)),
  ),
);
const LEGAL = {
  LEGAL_NAME: "Exemple",
  LEGAL_ADDRESS: "1 rue Exemple",
  LEGAL_EMAIL: "contact@exemple.test",
  LEGAL_COUNTRY: "Exemple",
  LEGAL_HOST: "Hébergeur",
};
const LIVE_STRIPE = {
  STRIPE_SECRET_KEY: "sk_live_x",
  STRIPE_WEBHOOK_SECRET: "whsec_x",
  STRIPE_PRO_PRODUCT_ID: "prod_x",
};
check(
  "pages légales absentes : signalé, sans bloquer une première mise en ligne",
  errorsWith({}).length === 0 && warningsWith({}).some((issue) => issue.includes("légales")),
);
check(
  "pages légales à moitié renseignées ou contact invalide : refusé",
  blocks({ LEGAL_NAME: "Exemple" }, "LEGAL_ADDRESS") &&
    blocks({ ...LEGAL, LEGAL_EMAIL: "contact" }, "LEGAL_EMAIL") &&
    errorsWith(LEGAL).length === 0,
);
check(
  "vrais paiements sans pages légales : refusé",
  blocks(LIVE_STRIPE, "légales") && errorsWith({ ...LIVE_STRIPE, ...LEGAL }).length === 0,
);
check(
  "aucune valeur affichée",
  !JSON.stringify(
    deploymentIssues({
      DATABASE_URL: "VALEUR",
      AUTH_SECRET: "VALEUR",
      NEXT_PUBLIC_APP_URL: "VALEUR",
    }),
  ).includes("VALEUR"),
);

// --- Plan du site et robots.txt ----------------------------------------------------

const sitemap = buildSitemap(
  "https://exemple.test",
  {
    articles: [{ slug: "faille-a", updatedAt: "2026-12-20T10:00:00Z" }],
    categories: [{ slug: "cloud" }],
    vulnerabilities: [{ cveId: "CVE-2026-0001", updatedAt: null }],
  },
  false,
);
const urls = sitemap.map(({ url }) => url);

check(
  "plan du site : pages, articles, catégories et vulnérabilités dans les deux langues",
  [
    "/fr",
    "/en",
    "/fr/actualites",
    "/en/news",
    "/fr/tarifs",
    "/en/pricing",
    "/fr/actualites/faille-a",
    "/en/news/faille-a",
    "/fr/categories/cloud",
    "/en/vulnerabilities/CVE-2026-0001",
  ].every((path) => urls.includes(`https://exemple.test${path}`)),
);
check("plan du site : aucun doublon", new Set(urls).size === urls.length);
check(
  "plan du site : ni recherche, ni compte, ni administration",
  !urls.some((url) => /recherche|search|tableau|dashboard|admin|connexion|login/.test(url)),
);
check(
  "plan du site : chaque page indique l'autre langue",
  sitemap.every(({ alternates }) => alternates?.languages?.fr && alternates.languages.en),
);
check(
  "plan du site : date de l'article reprise, jamais inventée",
  sitemap.find(({ url }) => url.endsWith("/fr/actualites/faille-a"))?.lastModified ===
    "2026-12-20T10:00:00Z" &&
    sitemap.find(({ url }) => url.endsWith("/fr/categories/cloud"))?.lastModified === undefined,
);

{
  // Selon le chargeur, l'export par défaut d'un fichier `.ts` arrive emballé.
  const robots = (robotsFile as { default?: typeof robotsFile }).default ?? robotsFile;
  const { rules, sitemap: address } = robots();
  check(
    "robots.txt : site ouvert, API fermée, plan indiqué",
    JSON.stringify(rules) === JSON.stringify({ userAgent: "*", allow: "/", disallow: "/api/" }) &&
      String(address).endsWith("/sitemap.xml"),
  );
}

console.log(`${passed}/${passed + failed} contrôles réussis (mise en ligne, aucun réseau)`);
process.exit(failed === 0 ? 0 : 1);
