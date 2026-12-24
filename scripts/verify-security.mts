import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { createClient } from "@supabase/supabase-js";

import nextConfig from "../next.config";
import { buildContentSecurityPolicy } from "../src/lib/security/csp";
import {
  attemptWithLimit,
  loginRules,
  normalizeIp,
  accountMailRules,
  passwordResetEmailRules,
  passwordResetRules,
  readApiRules,
  signUpRules,
  type RateLimitStore,
  type RateRule,
} from "../src/server/security/rate-limit";
import { createVisitorFetch, forwardableIp } from "../src/server/security/visitor-fetch";

/**
 * Vérification de la limitation des abus et de la CSP (Phase 11), sans réseau ni écriture
 * en base. Les fonctions SQL sont remplacées par un compteur en mémoire.
 *
 * Exécution : npm run verify:security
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

const SECRET = "secret-de-test";

function createStore(): RateLimitStore & { hits: Map<string, number> } {
  const hits = new Map<string, number>();

  return {
    hits,
    async take(rules) {
      if (rules.some(({ key, limit }) => (hits.get(key) ?? 0) >= limit)) {
        return 60;
      }

      rules.forEach(({ key }) => hits.set(key, (hits.get(key) ?? 0) + 1));
      return 0;
    },
    async release(keys) {
      keys.forEach((key) => hits.set(key, (hits.get(key) ?? 0) - 1));
    },
  };
}

// --- Adresses ----------------------------------------------------------------------
check(
  "adresse IP : première de la liste, sans espaces",
  normalizeIp(" 203.0.113.7 , 10.0.0.1") === "203.0.113.7",
);
check(
  "IPv6 : tout le réseau /64 compte pour un visiteur",
  normalizeIp("2001:db8:1:2:3:4:5:6") === normalizeIp("2001:0DB8:1:2::9") &&
    normalizeIp("2001:db8:1:2::1") !== normalizeIp("2001:db8:1:3::1"),
);
check("IPv4 écrite en IPv6 : même visiteur", normalizeIp("::ffff:203.0.113.7") === "203.0.113.7");
check(
  "adresse absente ou illisible : inconnue",
  [null, undefined, "", "unknown", "<script>"].every((value) => normalizeIp(value) === null),
);

// --- Adresse du visiteur transmise à Supabase Auth ---------------------------------

check("IPv4 transmise telle quelle", forwardableIp("203.0.113.7, 10.0.0.1") === "203.0.113.7");
check(
  "IPv6 transmise : adresse valide, commune à tout le réseau /64",
  forwardableIp("2001:db8:1:2:3:4:5:6") === "2001:db8:1:2::" &&
    forwardableIp("::1") === "0:0:0:0::",
);
check("adresse illisible : non transmise", forwardableIp("unknown") === null);

{
  const SUPABASE_URL = "https://projet.supabase.test";
  const PUBLIC_KEY = "sb_publishable_test";
  const SECRET_KEY = "sb_secret_test";
  type Sent = { path: string; headers: Headers };

  const connect = (secretKey: string | undefined, forwardedFor: string | null) => {
    const sent: Sent[] = [];
    const network: typeof fetch = async (input, init) => {
      sent.push({
        path: new URL(input instanceof Request ? input.url : input).pathname,
        headers: new Headers(init?.headers),
      });
      return Response.json({ error_code: "invalid_credentials" }, { status: 400 });
    };
    const client = createClient(SUPABASE_URL, PUBLIC_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        fetch: createVisitorFetch({
          url: SUPABASE_URL,
          publishableKey: PUBLIC_KEY,
          secretKey,
          forwardedFor,
          fetch: network,
        }),
      },
    });
    return { client, sent };
  };
  const isPublic = ({ headers }: Sent) =>
    headers.get("apikey") === PUBLIC_KEY &&
    !headers.has("sb-forwarded-for") &&
    ![...headers.values()].some((value) => value.includes(SECRET_KEY));

  const { client, sent } = connect(SECRET_KEY, "203.0.113.7");
  const credentials = { email: "a@example.test", password: "x" };
  await client.auth.signInWithPassword(credentials);
  await client.auth.signUp(credentials);
  await client.auth.resetPasswordForEmail(credentials.email);
  await client.auth.verifyOtp({ token_hash: "x", type: "email" });
  await client.auth.refreshSession({ refresh_token: "x" });
  check(
    "connexion, inscription, oubli, lien et session : adresse et clé secrète",
    sent.length >= 5 &&
      ["token", "signup", "recover", "verify"].every((name) =>
        sent.some(({ path }) => path === `/auth/v1/${name}`),
      ) &&
      sent.every(
        ({ headers }) =>
          headers.get("sb-forwarded-for") === "203.0.113.7" &&
          headers.get("apikey") === SECRET_KEY &&
          headers.get("authorization") === `Bearer ${SECRET_KEY}`,
      ),
  );

  sent.length = 0;
  await client.from("articles").select("id");
  await client.rpc("is_admin");
  check(
    "données : jamais la clé secrète, la RLS s'applique toujours",
    sent.length === 2 && sent.every(isPublic),
  );

  const direct = async (url: string, init: RequestInit) => {
    const calls: Sent[] = [];
    await createVisitorFetch({
      url: SUPABASE_URL,
      publishableKey: PUBLIC_KEY,
      secretKey: SECRET_KEY,
      forwardedFor: "203.0.113.7",
      fetch: async (input, options) => {
        calls.push({ path: String(input), headers: new Headers(options?.headers) });
        return new Response();
      },
    })(url, init);
    return calls[0];
  };
  const asReader = { apikey: PUBLIC_KEY, Authorization: "Bearer jeton-du-lecteur" };
  const change = await direct(`${SUPABASE_URL}/auth/v1/user`, { method: "PUT", headers: asReader });
  check(
    "nouveau mot de passe : le jeton du lecteur est gardé",
    change?.headers.get("authorization") === "Bearer jeton-du-lecteur" &&
      change.headers.get("apikey") === SECRET_KEY,
  );
  const elsewhere = await Promise.all(
    [
      `${SUPABASE_URL}/auth/v1/admin/users`,
      `${SUPABASE_URL}/auth/v1/logout`,
      `${SUPABASE_URL}/auth/v1/user`,
      `${SUPABASE_URL}/rest/v1/auth/v1/token`,
      `${SUPABASE_URL}.pirate.test/auth/v1/token`,
    ].map((url) => direct(url, { headers: asReader })),
  );
  check(
    "toute autre adresse : clé publique seulement",
    elsewhere.every((call) => call !== undefined && isPublic(call)),
  );

  const unavailable: [string | undefined, string | null][] = [
    [undefined, "203.0.113.7"],
    ["eyJ-ancienne-cle", "203.0.113.7"],
    [SECRET_KEY, "unknown"],
    [SECRET_KEY, null],
  ];
  const fallbacks = await Promise.all(
    unavailable.map(async ([key, ip]) => {
      const attempt = connect(key, ip);
      await attempt.client.auth.signInWithPassword(credentials);
      return attempt.sent;
    }),
  );
  check(
    "clé ou adresse manquante, ancienne clé : connexion comme avant",
    fallbacks.every((calls) => calls.length === 1 && calls.every(isPublic)),
  );
}

const usesPublicKey = readdirSync("src", { recursive: true, encoding: "utf8" })
  .filter((file) => /\.tsx?$/.test(file))
  .map((file) => readFileSync(path.join("src", file), "utf8"))
  .filter((source) =>
    /create(Server)?Client(<\w+>)?\(config\.url, config\.publishableKey/.test(source),
  );
check(
  "chaque client du serveur transmet l'adresse",
  usesPublicKey.length === 1 && usesPublicKey.every((source) => source.includes("visitorFetch(")),
);

// --- Limites -----------------------------------------------------------------------
const limits = (rules: RateRule[]) =>
  rules.map(({ limit, seconds }) => `${limit}/${seconds}`).join();
const IP = "203.0.113.7";
{
  const rules = loginRules(SECRET, IP, "Lea@Example.test");
  check(
    "connexion : 10 par visiteur et e-mail, 50 par visiteur",
    limits(rules) === "10/900,50/900",
  );
  check(
    "ni adresse IP ni e-mail en clair",
    rules.every(({ key }) => !/203|lea|example/i.test(key)),
  );
  check(
    "la casse de l'e-mail ne change rien",
    loginRules(SECRET, IP, "lea@example.test")[0]?.key === rules[0]?.key,
  );
  check(
    "un autre visiteur ne ferme pas le compte",
    loginRules(SECRET, "198.51.100.1", "lea@example.test").every(
      ({ key }) => !rules.some((rule) => rule.key === key),
    ),
  );
}
check(
  "inscription, mot de passe oublié et API",
  limits(signUpRules(SECRET, IP)) === "5/3600" &&
    limits(passwordResetRules(SECRET, IP)) === "5/3600" &&
    limits(passwordResetEmailRules(SECRET, "a@b.test")) === "3/3600" &&
    limits(accountMailRules(SECRET, "a@b.test")) === "5/3600" &&
    limits(readApiRules(SECRET, IP)) === "120/60",
);
check(
  "chaque action a son propre compteur",
  new Set(
    [
      ...loginRules(SECRET, IP, "a@b.test"),
      ...signUpRules(SECRET, IP),
      ...passwordResetRules(SECRET, IP),
      ...passwordResetEmailRules(SECRET, "a@b.test"),
      ...accountMailRules(SECRET, "a@b.test"),
      ...readApiRules(SECRET, IP),
    ].map(({ key }) => key),
  ).size === 7,
);
check(
  "adresse inconnue : aucune limite partagée par tous",
  loginRules(SECRET, null, "a@b.test").length === 0 &&
    signUpRules(SECRET, null).length === 0 &&
    readApiRules(SECRET, null).length === 0,
);

// --- Essais ------------------------------------------------------------------------
{
  const store = createStore();
  const rules = loginRules(SECRET, IP, "a@b.test");
  let tried = 0;
  const attempt = (result: string) =>
    attemptWithLimit(
      store,
      rules,
      async () => {
        tried += 1;
        return result;
      },
      (value) => value === "faux",
    );

  for (let index = 0; index < 20; index += 1) {
    await attempt("bon");
  }

  check("les réussites ne comptent pas", store.hits.get(rules[0]?.key ?? "") === 0);

  tried = 0;
  const burst = await Promise.all(Array.from({ length: 30 }, () => attempt("faux")));
  check(
    "rafale simultanée : dix essais, puis refus sans essayer",
    tried === 10 && burst.filter(({ limited }) => limited).length === 20,
  );
  check("même le bon mot de passe attend", (await attempt("bon")).limited);
}
{
  const store = createStore();
  const rules = signUpRules(SECRET, IP);
  const thrown = await attemptWithLimit(
    store,
    rules,
    async () => {
      throw new Error("réseau");
    },
    () => true,
  ).catch((error: Error) => error.message);
  check(
    "panne pendant l'essai : rendu, et l'erreur remonte",
    thrown === "réseau" && store.hits.get(rules[0]?.key ?? "") === 0,
  );
}
{
  const broken: RateLimitStore = {
    take: async () => {
      throw new Error("base");
    },
    release: async () => {
      throw new Error("base");
    },
  };
  const silent = console.error;
  console.error = () => undefined;
  const run = async () => "ok";
  const results = await Promise.all([
    attemptWithLimit(broken, signUpRules(SECRET, IP), run, () => false),
    attemptWithLimit(null, signUpRules(SECRET, IP), run, () => false),
  ]);
  console.error = silent;
  check(
    "compteur en panne ou non configuré : le site laisse passer",
    results.every((result) => !result.limited && result.result === "ok"),
  );
}

// --- Règles du navigateur (CSP) ------------------------------------------------------
{
  const parse = (policy: string) =>
    new Map(
      policy.split("; ").map((directive) => {
        const [name = "", ...values] = directive.split(" ");
        return [name, values.join(" ")];
      }),
    );
  const production = parse(buildContentSecurityPolicy({ development: false }));
  check(
    "CSP : rien ne vient d'un autre site",
    ["default-src", "connect-src", "font-src", "manifest-src", "worker-src", "base-uri"].every(
      (name) => production.get(name) === "'self'",
    ) &&
      production.get("script-src") === "'self' 'unsafe-inline'" &&
      production.get("style-src") === "'self' 'unsafe-inline'" &&
      production.get("img-src") === "'self' data:",
  );
  check(
    "CSP : ni code dans les attributs, ni cadre, ni objet",
    ["script-src-attr", "frame-src", "frame-ancestors", "object-src"].every(
      (name) => production.get(name) === "'none'",
    ),
  );
  check(
    "CSP : les formulaires ne vont qu'au site et à Stripe",
    production.get("form-action") ===
      "'self' https://checkout.stripe.com https://billing.stripe.com",
  );
  const development = parse(buildContentSecurityPolicy({ development: true }));
  check(
    "CSP : les outils de développement restent hors production",
    development.get("script-src")?.includes("'unsafe-eval'") === true &&
      ![...production.values()].some((value) => /unsafe-eval|ws:|\*/.test(value)),
  );
  // Selon le chargeur, l'export par défaut d'un fichier `.ts` arrive emballé.
  const config = (nextConfig as { default?: typeof nextConfig }).default ?? nextConfig;
  // Zod essaie `eval` au chargement, ce que la CSP bloque et signale dans la console.
  const loadsZod = readdirSync("src/components", { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx"))
    .filter((file) => {
      const source = readFileSync(path.join("src/components", file), "utf8");
      const imports = source.matchAll(
        /import \{([^}]*)\} from "@\/lib\/validation\/(?!constants")[^"]*"/g,
      );
      return (
        source.startsWith('"use client"') &&
        [...imports].some(([, names = ""]) =>
          names.split(",").some((name) => name.trim() !== "" && !name.trim().startsWith("type ")),
        )
      );
    });
  check(
    `navigateur : la validation reste sur le serveur ${loadsZod.join()}`,
    loadsZod.length === 0,
  );
  const [entry] = (await config.headers?.()) ?? [];
  const names = entry?.headers.map(({ key }) => key) ?? [];
  check(
    "CSP : envoyée sur toutes les adresses",
    entry?.source === "/:path*" && names.includes("Content-Security-Policy"),
  );
}

console.log(
  `${passed}/${passed + failed} contrôles réussis (limitation des abus, adresse des visiteurs et CSP, mocks uniquement)`,
);
process.exit(failed === 0 ? 0 : 1);
