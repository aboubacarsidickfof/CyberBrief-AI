import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { computeUrlHash, normalizeSourceUrl } from "../src/lib/ai/fingerprint";
import {
  AUTOMATION_SIGNATURE_HEADER,
  AUTOMATION_TIMESTAMP_HEADER,
  createAutomationSignature,
  verifyAutomationRequest,
  verifyAutomationSignature,
} from "../src/lib/automation/hmac";
import {
  ingestPayloadSchema,
  logPayloadSchema,
  resolveAnalysisLevel,
  INGEST_MAX_BODY_BYTES,
} from "../src/lib/automation/schemas";
import { readLimitedBody } from "../src/lib/automation/webhook";
import { isPublicIpAddress, verifyExternalUrl } from "../src/lib/security/url-verification";
import type { AnalyzeSourceInput } from "../src/lib/ai/schemas";
import {
  ingestAutomationItem,
  resolveProcessingStartedAt,
  type AutomationIngestDeps,
  type AutomationIngestItem,
  type AutomationIngestRepository,
  type AutomationSource,
  type IngestItemPatch,
  type NewIngestItemRow,
  type SourceLookupResult,
} from "../src/server/automation/ingest";
import {
  recordAutomationLog,
  type AutomationLogRepository,
  type NewAutomationLogRow,
} from "../src/server/automation/logs";
import type { AnalyzeSourceResult } from "../src/server/ai/analyze";
import type { IngestStatus } from "../src/types/database";

/**
 * Vérification de l'automatisation n8n (Phase 6) sans réseau ni écriture en
 * base : HMAC, lecture bornée, schémas, anti-SSRF, ingestion et journaux avec
 * dépôts et `fetch` simulés.
 *
 * Exécution : npm run verify:automation
 */

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean): void {
  if (condition) {
    passed += 1;
    return;
  }

  failed += 1;
  console.error(`ÉCHEC : ${name}`);
}

const FIXED_NOW = new Date("2026-12-18T10:00:00.000Z");
const NOW_SECONDS = Math.floor(FIXED_NOW.getTime() / 1000);
const SECRET = "test-webhook-secret-0123456789abcdef";
const CERT_SOURCE: AutomationSource = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "cert-fr",
  name: "CERT-FR",
  isActive: true,
};
const ARTICLE_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_ARTICLE_ID = "33333333-3333-4333-8333-333333333334";
const ANALYSIS_ID = "44444444-4444-4444-8444-444444444444";

function uuidFor(prefix: string, value: number): string {
  return `${prefix}-${String(value).padStart(12, "0")}`;
}

function ingestItemId(value: number): string {
  return `22222222-2222-4222-8222-${String(value).padStart(12, "0")}`;
}

// -----------------------------------------------------------------------------
// 1. HMAC + horodatage
// -----------------------------------------------------------------------------

const RAW_BODY = JSON.stringify({ hello: "world", nested: { a: 1 } });
const TIMESTAMP = String(NOW_SECONDS);
const VALID_SIGNATURE = createAutomationSignature(SECRET, TIMESTAMP, RAW_BODY);

check(
  "hmac : signature valide acceptée",
  verifyAutomationSignature({
    secret: SECRET,
    timestamp: TIMESTAMP,
    signature: VALID_SIGNATURE,
    rawBody: RAW_BODY,
    nowSeconds: NOW_SECONDS,
  }).ok,
);

check(
  "hmac : préfixe sha256= et majuscules acceptés",
  verifyAutomationSignature({
    secret: SECRET,
    timestamp: TIMESTAMP,
    signature: `sha256=${VALID_SIGNATURE.toUpperCase()}`,
    rawBody: RAW_BODY,
    nowSeconds: NOW_SECONDS,
  }).ok,
);

const tampered = verifyAutomationSignature({
  secret: SECRET,
  timestamp: TIMESTAMP,
  signature: VALID_SIGNATURE,
  rawBody: `${RAW_BODY} `,
  nowSeconds: NOW_SECONDS,
});
check("hmac : corps modifié rejeté", !tampered.ok && tampered.reason === "invalid_signature");

const wrongSecret = verifyAutomationSignature({
  secret: "un-autre-secret",
  timestamp: TIMESTAMP,
  signature: VALID_SIGNATURE,
  rawBody: RAW_BODY,
  nowSeconds: NOW_SECONDS,
});
check(
  "hmac : mauvais secret rejeté",
  !wrongSecret.ok && wrongSecret.reason === "invalid_signature",
);

const emptySecret = verifyAutomationSignature({
  secret: "",
  timestamp: TIMESTAMP,
  signature: VALID_SIGNATURE,
  rawBody: RAW_BODY,
  nowSeconds: NOW_SECONDS,
});
check("hmac : secret vide refusé", !emptySecret.ok && emptySecret.reason === "invalid_signature");

const missingTimestamp = verifyAutomationSignature({
  secret: SECRET,
  timestamp: null,
  signature: VALID_SIGNATURE,
  rawBody: RAW_BODY,
  nowSeconds: NOW_SECONDS,
});
check(
  "hmac : horodatage manquant",
  !missingTimestamp.ok && missingTimestamp.reason === "missing_timestamp",
);

const invalidTimestamp = verifyAutomationSignature({
  secret: SECRET,
  timestamp: "2026-12-18T10:00:00Z",
  signature: VALID_SIGNATURE,
  rawBody: RAW_BODY,
  nowSeconds: NOW_SECONDS,
});
check(
  "hmac : horodatage non numérique rejeté",
  !invalidTimestamp.ok && invalidTimestamp.reason === "invalid_timestamp",
);

const staleTimestamp = verifyAutomationSignature({
  secret: SECRET,
  timestamp: String(NOW_SECONDS - 301),
  signature: createAutomationSignature(SECRET, String(NOW_SECONDS - 301), RAW_BODY),
  rawBody: RAW_BODY,
  nowSeconds: NOW_SECONDS,
});
check(
  "hmac : horodatage expiré rejeté",
  !staleTimestamp.ok && staleTimestamp.reason === "stale_timestamp",
);

const futureTimestamp = verifyAutomationSignature({
  secret: SECRET,
  timestamp: String(NOW_SECONDS + 301),
  signature: createAutomationSignature(SECRET, String(NOW_SECONDS + 301), RAW_BODY),
  rawBody: RAW_BODY,
  nowSeconds: NOW_SECONDS,
});
check(
  "hmac : horodatage futur hors tolérance rejeté",
  !futureTimestamp.ok && futureTimestamp.reason === "stale_timestamp",
);

const boundaryTimestamp = String(NOW_SECONDS - 300);
check(
  "hmac : tolérance de 300 s acceptée à la borne",
  verifyAutomationSignature({
    secret: SECRET,
    timestamp: boundaryTimestamp,
    signature: createAutomationSignature(SECRET, boundaryTimestamp, RAW_BODY),
    rawBody: RAW_BODY,
    nowSeconds: NOW_SECONDS,
  }).ok,
);

const missingSignature = verifyAutomationSignature({
  secret: SECRET,
  timestamp: TIMESTAMP,
  signature: "",
  rawBody: RAW_BODY,
  nowSeconds: NOW_SECONDS,
});
check(
  "hmac : signature manquante",
  !missingSignature.ok && missingSignature.reason === "missing_signature",
);

const malformedSignature = verifyAutomationSignature({
  secret: SECRET,
  timestamp: TIMESTAMP,
  signature: "abc123",
  rawBody: RAW_BODY,
  nowSeconds: NOW_SECONDS,
});
check(
  "hmac : signature malformée rejetée",
  !malformedSignature.ok && malformedSignature.reason === "invalid_signature",
);

const headers = new Headers({
  [AUTOMATION_TIMESTAMP_HEADER]: TIMESTAMP,
  [AUTOMATION_SIGNATURE_HEADER]: VALID_SIGNATURE,
});
check(
  "hmac : lecture des en-têtes HTTP",
  verifyAutomationRequest({ headers, rawBody: RAW_BODY, secret: SECRET, nowSeconds: NOW_SECONDS })
    .ok,
);

// -----------------------------------------------------------------------------
// 2. Lecture bornée du corps
// -----------------------------------------------------------------------------

const smallBody = await readLimitedBody(
  new Request("https://app.example/api", { method: "POST", body: '{"a":1}' }),
  1024,
);
check("corps : lecture normale", smallBody.ok && smallBody.body === '{"a":1}');

const bigBody = await readLimitedBody(
  new Request("https://app.example/api", { method: "POST", body: "x".repeat(100) }),
  10,
);
check("corps : limite dépassée (flux)", !bigBody.ok && bigBody.reason === "too_large");

const declaredBig = await readLimitedBody(
  new Request("https://app.example/api", {
    method: "POST",
    headers: { "content-length": "9999" },
    body: "x",
  }),
  10,
);
check(
  "corps : limite dépassée (content-length)",
  !declaredBig.ok && declaredBig.reason === "too_large",
);

const invalidUtf8 = await readLimitedBody(
  new Request("https://app.example/api", { method: "POST", body: new Uint8Array([0xff, 0xfe]) }),
  10,
);
check("corps : UTF-8 invalide rejeté", !invalidUtf8.ok && invalidUtf8.reason === "unreadable");

const emptyBody = await readLimitedBody(
  new Request("https://app.example/api", { method: "POST" }),
  10,
);
check("corps : requête vide acceptée", emptyBody.ok && emptyBody.body === "");

// -----------------------------------------------------------------------------
// 3. Schémas Zod
// -----------------------------------------------------------------------------

const PAYLOAD = {
  sourceSlug: "cert-fr",
  externalId: "certfr-2026-avi-0001",
  url: "https://www.cert.ssi.gouv.fr/avis/CERTFR-2026-AVI-0001/?utm_source=n8n",
  title: "Avis de sécurité CERTFR-2026-AVI-0001",
  excerpt: "Une vulnérabilité critique affecte un routeur.",
  content: "Détails techniques de l'avis.",
  publishedAt: "2026-12-18T09:00:00+01:00",
  originalLocale: "fr",
  kind: "advisory",
  cveIds: ["CVE-2026-12345"],
};

const parsedPayload = ingestPayloadSchema.safeParse(PAYLOAD);
check(
  "schéma ingestion : charge valide acceptée (date avec fuseau)",
  parsedPayload.success && parsedPayload.data.kind === "advisory",
);

const minimalPayload = ingestPayloadSchema.safeParse({
  sourceSlug: "flux-rss",
  url: "https://example.org/actualite",
  title: "Actualité",
  originalLocale: "en",
});
check(
  "schéma ingestion : défauts kind=news et cveIds=[]",
  minimalPayload.success &&
    minimalPayload.data.kind === "news" &&
    minimalPayload.data.cveIds.length === 0,
);

check(
  "schéma ingestion : URL HTTP refusée",
  !ingestPayloadSchema.safeParse({ ...PAYLOAD, url: "http://example.org/a" }).success,
);
check(
  "schéma ingestion : URL avec identifiants refusée",
  !ingestPayloadSchema.safeParse({ ...PAYLOAD, url: "https://user:pass@example.org/a" }).success,
);
check(
  "schéma ingestion : champ inconnu refusé",
  !ingestPayloadSchema.safeParse({ ...PAYLOAD, unexpected: true }).success,
);
check(
  "schéma ingestion : slug invalide refusé",
  !ingestPayloadSchema.safeParse({ ...PAYLOAD, sourceSlug: "CERT_FR" }).success,
);
check(
  "schéma ingestion : CVE invalide refusée",
  !ingestPayloadSchema.safeParse({ ...PAYLOAD, cveIds: ["CVE-26-1"] }).success,
);

check(
  "niveau : advisory → technical_analysis",
  resolveAnalysisLevel({ kind: "advisory" }) === "technical_analysis",
);
check("niveau : news → quick_summary", resolveAnalysisLevel({ kind: "news" }) === "quick_summary");
check(
  "niveau : explicite respecté (deep_analysis)",
  resolveAnalysisLevel({ kind: "news", analysisLevel: "deep_analysis" }) === "deep_analysis",
);

const validLog = {
  runId: "run-20261218-001",
  workflowName: "cyberbrief-rss",
  step: "ingest",
  status: "success",
  sourceSlug: "cert-fr",
  message: "Élément traité",
  durationMs: 1234,
};
check("schéma journal : charge valide", logPayloadSchema.safeParse(validLog).success);
check(
  "schéma journal : statut invalide refusé",
  !logPayloadSchema.safeParse({ ...validLog, status: "done" }).success,
);
check(
  "schéma journal : UUID invalide refusé",
  !logPayloadSchema.safeParse({ ...validLog, ingestItemId: "pas-un-uuid" }).success,
);
check(
  "schéma journal : champ inconnu refusé",
  !logPayloadSchema.safeParse({ ...validLog, extra: 1 }).success,
);
check("constante corps ingestion", INGEST_MAX_BODY_BYTES === 128 * 1024);

// -----------------------------------------------------------------------------
// 4. Anti-SSRF (IP + vérification d'URL)
// -----------------------------------------------------------------------------

const publicIps = ["93.184.216.34", "8.8.8.8", "2606:4700:4700::1111", "2001:4860:4860::8888"];
const privateIps = [
  "127.0.0.1",
  "10.0.0.1",
  "172.16.0.1",
  "192.168.1.1",
  "169.254.169.254",
  "0.0.0.0",
  "100.64.0.1",
  "198.18.0.1",
  "224.0.0.1",
  "255.255.255.255",
  "::1",
  "::",
  "fe80::1",
  "fc00::1",
  "fd12:3456::1",
  "::ffff:127.0.0.1",
  "64:ff9b::192.168.1.1",
  "2001:db8::1",
  "not-an-ip",
];

check(
  "ssrf : adresses publiques autorisées",
  publicIps.every((ip) => isPublicIpAddress(ip)),
);
check(
  "ssrf : adresses privées/réservées bloquées",
  privateIps.every((ip) => !isPublicIpAddress(ip)),
);

const publicLookup = async () => [{ address: "93.184.216.34", family: 4 }];

let fetchCalls: Array<{ url: string; method?: string; redirect?: RequestRedirect }> = [];
const validUrlResult = await verifyExternalUrl("https://example.com/advisory", {
  lookup: publicLookup,
  fetchImpl: async (input, init) => {
    fetchCalls.push({ url: String(input), method: init?.method, redirect: init?.redirect });
    return new Response(null, { status: 200 });
  },
});
check(
  "url : URL publique valide acceptée (HEAD manuel)",
  validUrlResult.ok &&
    validUrlResult.status === 200 &&
    validUrlResult.redirects === 0 &&
    fetchCalls.length === 1 &&
    fetchCalls[0]?.method === "HEAD" &&
    fetchCalls[0]?.redirect === "manual",
);

fetchCalls = [];
const httpResult = await verifyExternalUrl("http://example.com/advisory", {
  lookup: publicLookup,
  fetchImpl: async (input, init) => {
    fetchCalls.push({ url: String(input), method: init?.method, redirect: init?.redirect });
    return new Response(null, { status: 200 });
  },
});
check(
  "url : schéma HTTP refusé sans requête",
  !httpResult.ok && httpResult.reason === "protocol_not_allowed" && fetchCalls.length === 0,
);

check(
  "url : identifiants intégrés refusés",
  await verifyExternalUrl("https://user:pass@example.com/", { lookup: publicLookup }).then(
    (result) => !result.ok && result.reason === "credentials_not_allowed",
  ),
);
check(
  "url : port non standard refusé",
  await verifyExternalUrl("https://example.com:8443/", { lookup: publicLookup }).then(
    (result) => !result.ok && result.reason === "port_not_allowed",
  ),
);
check(
  "url : localhost bloqué",
  await verifyExternalUrl("https://localhost/", { lookup: publicLookup }).then(
    (result) => !result.ok && result.reason === "blocked_hostname",
  ),
);
check(
  "url : sous-domaine .internal bloqué",
  await verifyExternalUrl("https://service.internal/", { lookup: publicLookup }).then(
    (result) => !result.ok && result.reason === "blocked_hostname",
  ),
);
check(
  "url : IP privée littérale bloquée",
  await verifyExternalUrl("https://169.254.169.254/latest/meta-data", {
    lookup: publicLookup,
  }).then((result) => !result.ok && result.reason === "private_address"),
);
check(
  "url : DNS privé bloqué",
  await verifyExternalUrl("https://internal.example/", {
    lookup: async () => [{ address: "10.1.2.3", family: 4 }],
    fetchImpl: async () => new Response(null, { status: 200 }),
  }).then((result) => !result.ok && result.reason === "private_address"),
);
check(
  "url : DNS mixte (public + privé) bloqué",
  await verifyExternalUrl("https://mixed.example/", {
    lookup: async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "127.0.0.1", family: 4 },
    ],
    fetchImpl: async () => new Response(null, { status: 200 }),
  }).then((result) => !result.ok && result.reason === "private_address"),
);
check(
  "url : échec DNS rejeté",
  await verifyExternalUrl("https://nx.example/", {
    lookup: async () => {
      throw new Error("ENOTFOUND");
    },
  }).then((result) => !result.ok && result.reason === "dns_failure"),
);

let redirectFetchCount = 0;
const redirectPrivate = await verifyExternalUrl("https://start.example/a", {
  lookup: publicLookup,
  fetchImpl: async () => {
    redirectFetchCount += 1;
    return new Response(null, {
      status: 302,
      headers: { location: "https://169.254.169.254/latest/meta-data" },
    });
  },
});
check(
  "url : redirection vers IP privée bloquée et revalidée",
  !redirectPrivate.ok && redirectPrivate.reason === "private_address" && redirectFetchCount === 1,
);

const fetchedRedirects: string[] = [];
const redirectPublic = await verifyExternalUrl("https://start.example/a", {
  lookup: async (host) => [
    { address: host === "start.example" ? "93.184.216.34" : "93.184.216.35", family: 4 },
  ],
  fetchImpl: async (input) => {
    const url = String(input);
    fetchedRedirects.push(url);
    if (url === "https://start.example/a") {
      return new Response(null, { status: 302, headers: { location: "https://other.example/b" } });
    }
    return new Response(null, { status: 200 });
  },
});
check(
  "url : redirection publique suivie",
  redirectPublic.ok &&
    redirectPublic.redirects === 1 &&
    redirectPublic.finalUrl === "https://other.example/b" &&
    fetchedRedirects.length === 2,
);

let tooManyFetchCount = 0;
const tooManyRedirects = await verifyExternalUrl("https://loop.example/0", {
  lookup: publicLookup,
  fetchImpl: async () => {
    tooManyFetchCount += 1;
    return new Response(null, {
      status: 302,
      headers: { location: `https://loop.example/${tooManyFetchCount}` },
    });
  },
  maxRedirects: 3,
});
check(
  "url : redirections plafonnées",
  !tooManyRedirects.ok &&
    tooManyRedirects.reason === "too_many_redirects" &&
    tooManyFetchCount === 4,
);

const missingLocation = await verifyExternalUrl("https://start.example/a", {
  lookup: publicLookup,
  fetchImpl: async () => new Response(null, { status: 302 }),
});
check(
  "url : redirection sans Location rejetée",
  !missingLocation.ok && missingLocation.reason === "redirect_invalid",
);

const fallbackMethods: Array<string | undefined> = [];
const fallbackGet = await verifyExternalUrl("https://head405.example/", {
  lookup: publicLookup,
  fetchImpl: async (_input, init) => {
    fallbackMethods.push(init?.method);
    if (init?.method === "HEAD") {
      return new Response(null, { status: 405 });
    }
    return new Response("ok", { status: 200 });
  },
});
check(
  "url : repli GET si HEAD refusé",
  fallbackGet.ok && fallbackGet.status === 200 && fallbackMethods.join(",") === "HEAD,GET",
);

const oversizedHeader = await verifyExternalUrl("https://big.example/", {
  lookup: publicLookup,
  fetchImpl: async (_input, init) => {
    if (init?.method === "HEAD") {
      return new Response(null, { status: 405 });
    }
    return new Response("ok", {
      status: 200,
      headers: { "content-length": "5000" },
    });
  },
  maxResponseBytes: 100,
});
check(
  "url : réponse trop volumineuse (content-length)",
  !oversizedHeader.ok && oversizedHeader.reason === "response_too_large",
);

const oversizedStream = await verifyExternalUrl("https://stream.example/", {
  lookup: publicLookup,
  fetchImpl: async (_input, init) => {
    if (init?.method === "HEAD") {
      return new Response(null, { status: 405 });
    }
    return new Response("x".repeat(200), { status: 200 });
  },
  maxResponseBytes: 50,
});
check(
  "url : réponse trop volumineuse (flux)",
  !oversizedStream.ok && oversizedStream.reason === "response_too_large",
);

const failedRequest = await verifyExternalUrl("https://down.example/", {
  lookup: publicLookup,
  fetchImpl: async () => {
    throw new Error("network down");
  },
});
check("url : échec réseau rejeté", !failedRequest.ok && failedRequest.reason === "request_failed");

const timeoutResult = await verifyExternalUrl("https://slow.example/", {
  lookup: publicLookup,
  fetchImpl: (_input, init) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
    }),
  timeoutMs: 25,
});
check("url : timeout global", !timeoutResult.ok && timeoutResult.reason === "timeout");

// -----------------------------------------------------------------------------
// 5. Ingestion (dépôt, vérification et analyse simulés)
// -----------------------------------------------------------------------------

const ANALYZED_RESULT: AnalyzeSourceResult = {
  status: "analyzed",
  analysisId: ANALYSIS_ID,
  articleId: ARTICLE_ID,
  slug: "avis-certfr-2026-avi-0001-12345678",
  fingerprint: "abcdef1234567890",
  estimatedCostUsd: 0.0123,
  categoryLinked: true,
  analysisLinked: true,
};

type StoredItem = {
  id: string;
  urlHash: string;
  status: IngestStatus;
  articleId: string | null;
  attempts: number;
  processingStartedAt: string;
  row: NewIngestItemRow | null;
};

type FakeIngestState = {
  sources: Map<string, SourceLookupResult>;
  items: Map<string, StoredItem>;
  nextInsertId: number;
  insertCalls: NewIngestItemRow[];
  patches: Array<{ id: string; patch: IngestItemPatch }>;
  analyzeInputs: AnalyzeSourceInput[];
  verifyCalls: string[];
  failFindSource: boolean;
  failFindItem: boolean;
  failInsert: boolean;
  failUpdate: boolean;
  raceDuplicate: boolean;
  raceExposed: boolean;
  loseClaim: boolean;
};

function createIngestState(): FakeIngestState {
  const sources = new Map<string, SourceLookupResult>();
  sources.set(CERT_SOURCE.slug, { status: "ok", source: CERT_SOURCE });
  return {
    sources,
    items: new Map(),
    nextInsertId: 1,
    insertCalls: [],
    patches: [],
    analyzeInputs: [],
    verifyCalls: [],
    failFindSource: false,
    failFindItem: false,
    failInsert: false,
    failUpdate: false,
    raceDuplicate: false,
    raceExposed: false,
    loseClaim: false,
  };
}

function createFakeIngestRepository(state: FakeIngestState): AutomationIngestRepository {
  return {
    async findSourceBySlug(slug) {
      if (state.failFindSource) {
        return { status: "error" };
      }

      return state.sources.get(slug) ?? { status: "not_found" };
    },

    async findIngestItemByUrlHash(urlHash) {
      if (state.failFindItem) {
        return { status: "error" };
      }

      if (state.raceDuplicate && !state.raceExposed) {
        state.raceExposed = true;
        return { status: "not_found" };
      }

      for (const item of state.items.values()) {
        if (item.urlHash === urlHash) {
          const summary: AutomationIngestItem = {
            id: item.id,
            status: item.status,
            articleId: item.articleId,
            attempts: item.attempts,
            processingStartedAt: item.processingStartedAt,
          };
          return { status: "ok", item: summary };
        }
      }

      return { status: "not_found" };
    },

    async insertIngestItem(row) {
      state.insertCalls.push(row);

      if (state.failInsert) {
        return { status: "error" };
      }

      if (state.raceDuplicate) {
        return { status: "duplicate" };
      }

      const id = ingestItemId(state.nextInsertId);
      state.nextInsertId += 1;
      state.items.set(id, {
        id,
        urlHash: row.url_hash,
        status: row.status,
        articleId: null,
        attempts: row.attempts,
        processingStartedAt: FIXED_NOW.toISOString(),
        row,
      });
      return { status: "created", id };
    },

    async claimIngestItem(expected, patch) {
      state.patches.push({ id: expected.id, patch });

      if (state.failUpdate) {
        return "error";
      }

      const item = state.items.get(expected.id);

      if (
        state.loseClaim ||
        !item ||
        item.status !== expected.status ||
        item.attempts !== expected.attempts
      ) {
        return "lost";
      }

      item.status = patch.status ?? item.status;
      item.attempts = patch.attempts ?? item.attempts;
      return "claimed";
    },

    async updateIngestItem(id, patch) {
      state.patches.push({ id, patch });

      if (state.failUpdate) {
        return false;
      }

      const item = state.items.get(id);

      if (!item) {
        return false;
      }

      if (patch.status !== undefined) {
        item.status = patch.status;
      }

      if (patch.article_id !== undefined) {
        item.articleId = patch.article_id;
      }

      if (patch.attempts !== undefined) {
        item.attempts = patch.attempts;
      }

      return true;
    },
  };
}

function preloadIngestItem(
  state: FakeIngestState,
  url: string,
  status: IngestStatus,
  articleId: string | null,
  attempts = 1,
  processingStartedAt = FIXED_NOW.toISOString(),
): string {
  const id = ingestItemId(900);
  state.items.set(id, {
    id,
    urlHash: computeUrlHash(normalizeSourceUrl(url)),
    status,
    articleId,
    attempts,
    processingStartedAt,
    row: null,
  });
  return id;
}

function makeIngestDeps(
  state: FakeIngestState,
  options: {
    analysis?: AnalyzeSourceResult | (() => Promise<AnalyzeSourceResult>);
    verifyUrl?: AutomationIngestDeps["verifyUrl"];
  } = {},
): AutomationIngestDeps {
  const analysis = options.analysis ?? ANALYZED_RESULT;

  return {
    repository: createFakeIngestRepository(state),
    analyze: async (input) => {
      state.analyzeInputs.push(input);
      return typeof analysis === "function" ? analysis() : analysis;
    },
    verifyUrl: async (url) => {
      state.verifyCalls.push(url);

      if (options.verifyUrl) {
        return options.verifyUrl(url);
      }

      return { ok: true, finalUrl: url, status: 200, redirects: 0 };
    },
    now: () => FIXED_NOW,
  };
}

// 5.1 Succès nominal
{
  const state = createIngestState();
  const result = await ingestAutomationItem(PAYLOAD, makeIngestDeps(state));
  const inserted = state.insertCalls[0];
  const input = state.analyzeInputs[0];
  const stored = [...state.items.values()][0];
  const normalizedUrl = normalizeSourceUrl(PAYLOAD.url);
  const expectedSlug = "avis-certfr-2026-avi-0001-12345678";

  check("ingestion : succès nominal → processed", result.status === "processed" && !result.cached);
  check(
    "ingestion : réponse complète (article, analyse, slug, coût)",
    result.status === "processed" &&
      result.articleId === ARTICLE_ID &&
      result.analysisId === ANALYSIS_ID &&
      result.slug === expectedSlug &&
      result.estimatedCostUsd === 0.0123,
  );
  check(
    "ingestion : ligne ingest_items créée en processing (1 tentative)",
    Boolean(inserted) &&
      inserted.status === "processing" &&
      inserted.attempts === 1 &&
      inserted.source_id === CERT_SOURCE.id &&
      inserted.external_id === "certfr-2026-avi-0001" &&
      inserted.canonical_url === normalizedUrl &&
      inserted.url_hash === computeUrlHash(PAYLOAD.url) &&
      typeof inserted.content_hash === "string" &&
      inserted.content_hash.length === 64,
  );
  check(
    "ingestion : raw_payload minimal et normalisé",
    inserted?.raw_payload?.kind === "advisory" &&
      inserted?.raw_payload?.analysisLevel === "technical_analysis" &&
      Array.isArray(inserted?.raw_payload?.cveIds) &&
      inserted?.raw_payload?.hasContent === true,
  );
  check(
    "ingestion : vérification d'URL appelée sur l'URL normalisée",
    state.verifyCalls.length === 1 && state.verifyCalls[0] === normalizedUrl,
  );
  check(
    "ingestion : entrée d'analyse mappée (niveau, résumé, contenu, date UTC)",
    Boolean(input) &&
      input.sourceUrl === normalizedUrl &&
      input.sourceId === CERT_SOURCE.id &&
      input.sourceName === CERT_SOURCE.name &&
      input.externalId === "certfr-2026-avi-0001" &&
      input.ingestItemId === stored?.id &&
      input.originalLocale === "fr" &&
      input.originalTitle === PAYLOAD.title &&
      input.originalSummary === PAYLOAD.excerpt &&
      input.originalContent === PAYLOAD.content &&
      input.publishedAt === "2026-12-18T08:00:00.000Z" &&
      input.level === "technical_analysis",
  );
  check(
    "ingestion : statut final processed + article lié + date",
    stored?.status === "processed" &&
      stored.articleId === ARTICLE_ID &&
      state.patches.some(
        (entry) =>
          entry.id === stored.id &&
          entry.patch.status === "processed" &&
          entry.patch.article_id === ARTICLE_ID &&
          entry.patch.processed_at === FIXED_NOW.toISOString(),
      ),
  );
}

// 5.2 Analyse en cache
{
  const state = createIngestState();
  const cached: AnalyzeSourceResult = {
    status: "cached",
    analysisId: ANALYSIS_ID,
    articleId: ARTICLE_ID,
    fingerprint: "abcdef1234567890",
  };
  const result = await ingestAutomationItem(PAYLOAD, makeIngestDeps(state, { analysis: cached }));
  const stored = [...state.items.values()][0];

  check(
    "ingestion : analyse en cache → processed cached sans coût",
    result.status === "processed" &&
      result.cached &&
      result.articleId === ARTICLE_ID &&
      result.analysisId === ANALYSIS_ID &&
      result.slug === null &&
      result.estimatedCostUsd === null,
  );
  check(
    "ingestion : cache → ingest_items processed",
    stored?.status === "processed" && stored.articleId === ARTICLE_ID,
  );
}

// 5.3 Doublon déjà traité (idempotence sans réseau ni IA)
{
  const state = createIngestState();
  const existingId = preloadIngestItem(state, PAYLOAD.url, "processed", ARTICLE_ID);
  const result = await ingestAutomationItem(PAYLOAD, makeIngestDeps(state));

  check(
    "ingestion : doublon déjà traité → réponse idempotente",
    result.status === "duplicate" &&
      result.ingestItemId === existingId &&
      result.articleId === ARTICLE_ID &&
      result.ingestStatus === "processed",
  );
  check(
    "ingestion : doublon déjà traité → ni vérification URL ni IA",
    state.verifyCalls.length === 0 &&
      state.analyzeInputs.length === 0 &&
      state.insertCalls.length === 0,
  );
}

// 5.4 Course sur l'insertion (contrainte unique)
{
  const state = createIngestState();
  state.raceDuplicate = true;
  const existingId = preloadIngestItem(state, PAYLOAD.url, "processing", null);
  const result = await ingestAutomationItem(PAYLOAD, makeIngestDeps(state));

  check(
    "ingestion : course sur url_hash → doublon renvoyé",
    result.status === "duplicate" && result.ingestItemId === existingId,
  );
  check("ingestion : course sur url_hash → pas d'analyse IA", state.analyzeInputs.length === 0);
}

// 5.5 Reprise d'un élément en échec
{
  const state = createIngestState();
  const existingId = preloadIngestItem(state, PAYLOAD.url, "failed", null, 1);
  const result = await ingestAutomationItem(PAYLOAD, makeIngestDeps(state));
  const stored = state.items.get(existingId);

  check(
    "ingestion : échec précédent repris (tentatives incrémentées)",
    result.status === "processed" &&
      stored?.attempts === 2 &&
      state.patches[0]?.patch.status === "processing" &&
      state.patches[0]?.patch.attempts === 2 &&
      state.patches[1]?.patch.status === "processed",
  );
  check("ingestion : reprise → analyse relancée une fois", state.analyzeInputs.length === 1);
}

// 5.5 bis Élément resté en processing après une interruption
function minutesBefore(minutes: number): string {
  return new Date(FIXED_NOW.getTime() - minutes * 60_000).toISOString();
}

{
  const state = createIngestState();
  const id = preloadIngestItem(state, PAYLOAD.url, "processing", null, 1, minutesBefore(16));
  const result = await ingestAutomationItem(PAYLOAD, makeIngestDeps(state));

  check(
    "ingestion : processing abandonné (> 15 min) → repris et traité",
    result.status === "processed" &&
      state.items.get(id)?.status === "processed" &&
      state.items.get(id)?.attempts === 2 &&
      state.analyzeInputs.length === 1,
  );
  check(
    "ingestion : reprise → nouveau début de traitement enregistré",
    state.patches[0]?.patch.raw_payload?.processingStartedAt === FIXED_NOW.toISOString(),
  );
}

{
  const state = createIngestState();
  preloadIngestItem(state, PAYLOAD.url, "processing", null, 1, minutesBefore(14));
  const result = await ingestAutomationItem(PAYLOAD, makeIngestDeps(state));

  check(
    "ingestion : processing récent → doublon sans IA",
    result.status === "duplicate" && state.analyzeInputs.length === 0,
  );
}

{
  const state = createIngestState();
  state.loseClaim = true;
  preloadIngestItem(state, PAYLOAD.url, "processing", null, 1, minutesBefore(16));
  const result = await ingestAutomationItem(PAYLOAD, makeIngestDeps(state));

  check(
    "ingestion : reprise concurrente perdue → doublon sans IA",
    result.status === "duplicate" && state.analyzeInputs.length === 0,
  );
}

check(
  "ingestion : début de traitement lu dans raw_payload, sinon received_at",
  resolveProcessingStartedAt({ processingStartedAt: minutesBefore(1) }, minutesBefore(99)) ===
    minutesBefore(1) &&
    resolveProcessingStartedAt({ kind: "news" }, minutesBefore(99)) === minutesBefore(99) &&
    resolveProcessingStartedAt({ processingStartedAt: "invalide" }, minutesBefore(99)) ===
      minutesBefore(99) &&
    resolveProcessingStartedAt(null, minutesBefore(99)) === minutesBefore(99),
);

// 5.6 Source inconnue / inactive / erreurs de dépôt
{
  const state = createIngestState();
  const result = await ingestAutomationItem(
    { ...PAYLOAD, sourceSlug: "source-inconnue" },
    makeIngestDeps(state),
  );
  check(
    "ingestion : source inconnue → source_unavailable",
    result.status === "source_unavailable" &&
      result.message === "Source inconnue." &&
      state.verifyCalls.length === 0 &&
      state.insertCalls.length === 0,
  );
}

{
  const state = createIngestState();
  state.sources.set(CERT_SOURCE.slug, {
    status: "ok",
    source: { ...CERT_SOURCE, isActive: false },
  });
  const result = await ingestAutomationItem(PAYLOAD, makeIngestDeps(state));
  check(
    "ingestion : source inactive → source_unavailable",
    result.status === "source_unavailable" && result.message === "Source inactive.",
  );
}

{
  const state = createIngestState();
  state.failFindSource = true;
  const result = await ingestAutomationItem(PAYLOAD, makeIngestDeps(state));
  check("ingestion : erreur dépôt source → unavailable", result.status === "unavailable");
}

{
  const state = createIngestState();
  state.failFindItem = true;
  const result = await ingestAutomationItem(PAYLOAD, makeIngestDeps(state));
  check("ingestion : erreur dépôt ingest_items → unavailable", result.status === "unavailable");
}

{
  const state = createIngestState();
  state.failInsert = true;
  const result = await ingestAutomationItem(PAYLOAD, makeIngestDeps(state));
  check(
    "ingestion : échec d'insertion → unavailable sans IA",
    result.status === "unavailable" && state.analyzeInputs.length === 0,
  );
}

{
  const state = createIngestState();
  preloadIngestItem(state, PAYLOAD.url, "failed", null, 1);
  state.failUpdate = true;
  const result = await ingestAutomationItem(PAYLOAD, makeIngestDeps(state));
  check(
    "ingestion : échec de mise à jour à la reprise → unavailable sans IA",
    result.status === "unavailable" && state.analyzeInputs.length === 0,
  );
}

// 5.7 Charge invalide et URL refusée
{
  const state = createIngestState();
  const result = await ingestAutomationItem(
    { ...PAYLOAD, url: "http://example.org/a" },
    makeIngestDeps(state),
  );
  check(
    "ingestion : charge invalide → invalid_payload avec chemin url",
    result.status === "invalid_payload" &&
      result.issues.some((issue) => issue.path === "url") &&
      state.verifyCalls.length === 0 &&
      state.insertCalls.length === 0,
  );
}

{
  const state = createIngestState();
  const result = await ingestAutomationItem(
    PAYLOAD,
    makeIngestDeps(state, {
      verifyUrl: async () => ({ ok: false, reason: "private_address" }),
    }),
  );
  check(
    "ingestion : URL privée refusée avant écriture",
    result.status === "url_rejected" &&
      result.reason === "private_address" &&
      result.message.includes("privée") &&
      state.insertCalls.length === 0 &&
      state.analyzeInputs.length === 0,
  );
}

{
  const state = createIngestState();
  const result = await ingestAutomationItem(
    PAYLOAD,
    makeIngestDeps(state, {
      verifyUrl: async () => {
        throw new Error("boom");
      },
    }),
  );
  check(
    "ingestion : exception de vérification → url_rejected request_failed",
    result.status === "url_rejected" && result.reason === "request_failed",
  );
}

// 5.8 Résultats d'analyse non nominaux
{
  const state = createIngestState();
  const result = await ingestAutomationItem(
    PAYLOAD,
    makeIngestDeps(state, {
      analysis: {
        status: "failed",
        analysisId: ANALYSIS_ID,
        error: "Sortie IA non conforme après 2 tentatives.",
        attempts: 2,
      },
    }),
  );
  const stored = [...state.items.values()][0];
  check(
    "ingestion : analyse échouée → ingest_items failed + erreur",
    result.status === "failed" &&
      result.analysisId === ANALYSIS_ID &&
      result.error.includes("non conforme") &&
      stored?.status === "failed" &&
      state.patches.at(-1)?.patch.error_message === result.error,
  );
}

{
  const state = createIngestState();
  const result = await ingestAutomationItem(
    PAYLOAD,
    makeIngestDeps(state, {
      analysis: { status: "invalid_input", issues: ["sourceUrl : URL invalide"] },
    }),
  );
  const stored = [...state.items.values()][0];
  check(
    "ingestion : entrée d'analyse invalide → failed",
    result.status === "failed" &&
      result.analysisId === null &&
      result.error.includes("Entrée d'analyse invalide") &&
      stored?.status === "failed",
  );
}

{
  const state = createIngestState();
  const result = await ingestAutomationItem(
    PAYLOAD,
    makeIngestDeps(state, {
      analysis: { status: "budget_exceeded", monthSpendUsd: 25, budgetUsd: 25 },
    }),
  );
  const stored = [...state.items.values()][0];
  check(
    "ingestion : plafond mensuel → failed sans article",
    result.status === "failed" &&
      result.error.includes("Plafond mensuel") &&
      stored?.status === "failed",
  );
}

{
  const state = createIngestState();
  const result = await ingestAutomationItem(
    PAYLOAD,
    makeIngestDeps(state, {
      analysis: { status: "unavailable", reason: "repository_unavailable" },
    }),
  );
  const stored = [...state.items.values()][0];
  check(
    "ingestion : analyse indisponible → unavailable + ingest_items failed",
    result.status === "unavailable" &&
      stored?.status === "failed" &&
      state.patches.at(-1)?.patch.error_message === "analysis_unavailable:repository_unavailable",
  );
}

{
  const state = createIngestState();
  const result = await ingestAutomationItem(
    PAYLOAD,
    makeIngestDeps(state, {
      analysis: {
        status: "duplicate",
        articleId: OTHER_ARTICLE_ID,
        articleStatus: "pending_review",
      },
    }),
  );
  const stored = [...state.items.values()][0];
  check(
    "ingestion : article déjà présent → duplicate et lien article",
    result.status === "duplicate" &&
      result.ingestStatus === "duplicate" &&
      result.articleId === OTHER_ARTICLE_ID &&
      stored?.status === "duplicate" &&
      stored.articleId === OTHER_ARTICLE_ID,
  );
}

{
  const state = createIngestState();
  const result = await ingestAutomationItem(
    PAYLOAD,
    makeIngestDeps(state, {
      analysis: async () => {
        throw new Error("panne inattendue");
      },
    }),
  );
  const stored = [...state.items.values()][0];
  check(
    "ingestion : exception d'analyse → failed générique",
    result.status === "failed" &&
      result.error === "Erreur interne de l'analyse." &&
      stored?.status === "failed",
  );
}

// -----------------------------------------------------------------------------
// 6. Journalisation automation_logs
// -----------------------------------------------------------------------------

type FakeLogState = {
  sources: Map<string, SourceLookupResult>;
  ingestItems: Set<string>;
  articles: Set<string>;
  rows: NewAutomationLogRow[];
  failFindSource: boolean;
  failRecordExists: boolean;
  failInsert: boolean;
};

function createLogState(): FakeLogState {
  const sources = new Map<string, SourceLookupResult>();
  sources.set(CERT_SOURCE.slug, { status: "ok", source: CERT_SOURCE });
  return {
    sources,
    ingestItems: new Set([ingestItemId(1)]),
    articles: new Set([ARTICLE_ID]),
    rows: [],
    failFindSource: false,
    failRecordExists: false,
    failInsert: false,
  };
}

function createFakeLogRepository(state: FakeLogState): AutomationLogRepository {
  return {
    async findSourceBySlug(slug) {
      if (state.failFindSource) {
        return { status: "error" };
      }

      return state.sources.get(slug) ?? { status: "not_found" };
    },
    async recordExists(table, id) {
      if (state.failRecordExists) {
        return { status: "error" };
      }

      const set = table === "ingest_items" ? state.ingestItems : state.articles;
      return { status: "ok", exists: set.has(id) };
    },
    async insertAutomationLog(row) {
      if (state.failInsert) {
        return { status: "error" };
      }

      state.rows.push(row);
      return { status: "created", id: 100 + state.rows.length };
    },
  };
}

{
  const state = createLogState();
  const result = await recordAutomationLog(validLog, {
    repository: createFakeLogRepository(state),
  });
  const row = state.rows[0];

  check("journal : enregistrement valide", result.status === "recorded" && result.id === 101);
  check(
    "journal : champs mappés (source, run, étape, durée)",
    row?.run_id === "run-20261218-001" &&
      row.workflow_name === "cyberbrief-rss" &&
      row.step === "ingest" &&
      row.status === "success" &&
      row.source_id === CERT_SOURCE.id &&
      row.ingest_item_id === null &&
      row.article_id === null &&
      row.duration_ms === 1234,
  );
}

{
  const state = createLogState();
  const result = await recordAutomationLog(
    {
      runId: "run-2",
      workflowName: "cyberbrief-rss",
      status: "failed",
      ingestItemId: ingestItemId(1),
      articleId: ARTICLE_ID,
      message: "Erreur",
      errorDetails: { step: "ingest", code: "E_HTTP" },
    },
    { repository: createFakeLogRepository(state) },
  );
  const row = state.rows[0];

  check(
    "journal : références existantes résolues",
    result.status === "recorded" &&
      row?.ingest_item_id === ingestItemId(1) &&
      row.article_id === ARTICLE_ID &&
      row.error_details?.code === "E_HTTP" &&
      row.source_id === null &&
      row.duration_ms === null,
  );
}

{
  const state = createLogState();
  const result = await recordAutomationLog(
    { ...validLog, status: "invalide" },
    {
      repository: createFakeLogRepository(state),
    },
  );
  check(
    "journal : charge invalide rejetée sans insertion",
    result.status === "invalid_payload" && state.rows.length === 0,
  );
}

{
  const state = createLogState();
  const result = await recordAutomationLog(
    { ...validLog, sourceSlug: "source-inconnue" },
    { repository: createFakeLogRepository(state) },
  );
  check(
    "journal : source inconnue → invalid_payload",
    result.status === "invalid_payload" &&
      result.issues.some((issue) => issue.path === "sourceSlug") &&
      state.rows.length === 0,
  );
}

{
  const state = createLogState();
  const result = await recordAutomationLog(
    {
      runId: "run-3",
      workflowName: "cyberbrief-rss",
      status: "failed",
      ingestItemId: ingestItemId(77),
      articleId: uuidFor("55555555-5555-4555-8555", 1),
    },
    { repository: createFakeLogRepository(state) },
  );
  check(
    "journal : références inconnues → invalid_payload (deux champs)",
    result.status === "invalid_payload" &&
      result.issues.some((issue) => issue.path === "ingestItemId") &&
      result.issues.some((issue) => issue.path === "articleId") &&
      state.rows.length === 0,
  );
}

{
  const state = createLogState();
  state.failFindSource = true;
  const result = await recordAutomationLog(validLog, {
    repository: createFakeLogRepository(state),
  });
  check("journal : erreur dépôt source → unavailable", result.status === "unavailable");
}

{
  const state = createLogState();
  state.failInsert = true;
  const result = await recordAutomationLog(validLog, {
    repository: createFakeLogRepository(state),
  });
  check("journal : échec d'insertion → unavailable", result.status === "unavailable");
}

// --- Workflow n8n fourni --------------------------------------------------------

{
  type WorkflowNode = {
    name: string;
    type: string;
    onError?: string;
    parameters: { jsCode?: string; url?: string };
  };
  const workflow = JSON.parse(
    readFileSync("automation/n8n/cyberbrief-rss-to-ingest.json", "utf8"),
  ) as {
    nodes: WorkflowNode[];
    connections: Record<string, { main: { node: string }[][] }>;
    active: boolean;
  };
  const chain = ["Toutes les 30 minutes"];

  for (let next: string | undefined = chain[0]; next;) {
    next = workflow.connections[next]?.main[0]?.[0]?.node;
    if (next) chain.push(next);
  }

  const node = (name: string) => workflow.nodes.find((entry) => entry.name === name);
  const summarize = (responses: unknown[]) => {
    const code = node("Résumer et signer le journal")?.parameters.jsCode ?? "return [];";
    const execute = new Function("require", "$env", "items", "$execution", "$workflow", code);
    const [output] = execute(
      createRequire(import.meta.url),
      { AUTOMATION_WEBHOOK_SECRET: SECRET, CYBERBRIEF_APP_URL: "https://app.example/" },
      responses.map((json) => ({ json })),
      { id: "812" },
      { name: "CyberBrief" },
    ) as { json: { rawBody: string; headers: Record<string, string>; targetUrl: string } }[];
    return output?.json;
  };
  const ok = (status: string) => ({ statusCode: 200, body: { data: { status } } });
  const payloadOf = (responses: unknown[]) =>
    logPayloadSchema.safeParse(JSON.parse(summarize(responses)?.rawBody ?? "null")).data;

  check(
    "workflow : inactif, le journal part après l'ingestion",
    !workflow.active &&
      chain
        .join(" > ")
        .endsWith(
          "POST /api/v1/automation/ingest > Résumer et signer le journal > POST /api/v1/automation/logs",
        ),
  );
  check(
    "workflow : un élément refusé n'interrompt pas l'exécution",
    node("POST /api/v1/automation/ingest")?.onError === "continueRegularOutput",
  );

  const signed = summarize([ok("processed"), ok("duplicate")]);
  check(
    "workflow : journal signé et accepté par le schéma",
    signed?.targetUrl === "https://app.example/api/v1/automation/logs" &&
      createAutomationSignature(
        SECRET,
        signed.headers["X-CyberBrief-Timestamp"] ?? "",
        signed.rawBody,
      ) === signed.headers["X-CyberBrief-Signature"],
  );

  const success = payloadOf([ok("processed"), ok("duplicate")]);
  check(
    "workflow : exécution réussie",
    success?.status === "success" &&
      success.runId === "n8n-812" &&
      success.sourceSlug === "cert-fr",
  );

  const partial = payloadOf([
    ok("processed"),
    { statusCode: 200, body: { data: { status: "failed", error: "Budget atteint" } } },
    { error: { message: "timeout" } },
  ]);
  check(
    "workflow : échecs partiels comptés et détaillés",
    partial?.status === "partial" &&
      JSON.stringify(partial.errorDetails) ===
        JSON.stringify({ errors: ["Budget atteint", "timeout"] }),
  );
  check(
    "workflow : aucun succès → échec",
    payloadOf([{ statusCode: 503, body: { error: { code: "service_unavailable" } } }])?.status ===
      "failed",
  );
}

// -----------------------------------------------------------------------------

console.log(
  `${passed}/${passed + failed} contrôles réussis (automatisation n8n, mocks uniquement)`,
);

if (failed > 0) {
  process.exitCode = 1;
}
