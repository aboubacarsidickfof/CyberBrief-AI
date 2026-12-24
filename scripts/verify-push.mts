import { createECDH, createPublicKey, randomBytes, verify } from "node:crypto";
import { createRequire } from "node:module";
import vm from "node:vm";

import { generateVAPIDKeys } from "web-push";

import { buildServiceWorker } from "../src/lib/pwa/service-worker";
import { isPushEndpoint, parsePushSubscription } from "../src/lib/validation/push";
import en from "../src/messages/en.json";
import fr from "../src/messages/fr.json";
import { sendEmails } from "../src/server/email/run";
import { buildPushPayload, type PushClaim } from "../src/server/push/message";
import {
  buildPushRequest,
  classifyPushResponse,
  isValidVapidPair,
} from "../src/server/push/request";

/**
 * Vérification des notifications sur l'appareil (Phase 10), sans réseau ni
 * écriture en base. Le chiffrement est contrôlé en déchiffrant le message.
 *
 * Exécution : npm run verify:push
 */

const require = createRequire(import.meta.url);
const ece = require("http_ece") as {
  decrypt(body: Buffer, options: Record<string, unknown>): Buffer;
};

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

const APP = "https://site.test";
const device = createECDH("prime256v1");
const p256dh = device.generateKeys().toString("base64url");
const auth = randomBytes(16);
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc:DEF_1-2";

// --- Adresses d'envoi --------------------------------------------------------------
{
  check(
    "adresses officielles acceptées",
    [
      ENDPOINT,
      "https://updates.push.services.mozilla.com/wpush/v2/gAAA",
      "https://web.push.apple.com/QABC",
      "https://wns2-par02p.notify.windows.com/w/?token=BQ%3d",
    ].every(isPushEndpoint),
  );
  check(
    "autres adresses refusées, même ressemblantes",
    [
      "http://fcm.googleapis.com/fcm/send/a",
      "https://fcm.googleapis.com.evil.test/a",
      "https://evilpush.apple.com/a",
      "https://evil.test/#.push.apple.com/a",
      "https://evil.test/?x=https://fcm.googleapis.com/",
      "https://fcm.googleapis.com@evil.test/a",
      "https://user:pass@fcm.googleapis.com/a",
      "https://fcm.googleapis.com:8443/a",
      "https://127.0.0.1/a",
      "https://storage.googleapis.com/a",
      "pas une adresse",
    ].every((value) => !isPushEndpoint(value)),
  );
}
{
  const valid = { endpoint: ENDPOINT, keys: { p256dh, auth: auth.toString("base64url") } };
  const parse = (value: unknown) => parsePushSubscription(JSON.stringify(value));
  check("appareil : abonnement du navigateur accepté", parse(valid)?.endpoint === ENDPOINT);
  check(
    "appareil : saisies refusées",
    parsePushSubscription("{") === null &&
      parsePushSubscription(undefined) === null &&
      parse({ ...valid, endpoint: "https://evil.test/a" }) === null &&
      parse({ ...valid, endpoint: `${ENDPOINT}${"a".repeat(1000)}` }) === null &&
      parse({ ...valid, keys: { p256dh: "court", auth: "court" } }) === null,
  );
}

// --- Contenu -----------------------------------------------------------------------
function claim(values: Partial<PushClaim> = {}): PushClaim {
  return {
    emailId: "11111111-2222-4333-8444-555555555555",
    subscription: { endpoint: ENDPOINT, keys: { p256dh, auth: auth.toString("base64url") } },
    locale: "fr",
    total: 1,
    articles: [{ slug: "faille-vpn", title: "Faille\nVPN", alert: "Mes VPN" }],
    ...values,
  };
}
{
  const one = buildPushPayload(claim(), { fr, en });
  check(
    "un article : titre, alerte et lien vers la fiche",
    one.title === "Faille VPN" &&
      one.body === "Mes VPN" &&
      one.url === "/fr/actualites/faille-vpn" &&
      one.tag === claim().emailId,
  );
  const many = buildPushPayload(
    claim({
      locale: "en",
      total: 3,
      articles: ["A", "B", "C"].map((title) => ({ slug: title, title, alert: null })),
    }),
    { fr, en },
  );
  check(
    "plusieurs articles : une notification, vers la liste",
    many.title.includes("3") && many.body.includes("A") && many.url.startsWith("/en/dashboard/"),
  );
  const long = buildPushPayload(
    claim({
      articles: [{ slug: "x".repeat(200), title: "é".repeat(500), alert: "é".repeat(500) }],
    }),
    { fr, en },
  );
  check(
    "contenu toujours sous la limite des services",
    Buffer.byteLength(JSON.stringify(long)) < 3000,
  );
}

// --- Chiffrement et signature --------------------------------------------------------
const vapid = generateVAPIDKeys();
{
  const request = buildPushRequest(claim().subscription, '{"title":"Bonjour"}', {
    ...vapid,
    subject: APP,
  });
  const decrypted = ece.decrypt(request.body, {
    version: "aes128gcm",
    privateKey: device,
    authSecret: auth.toString("base64url"),
  });
  check(
    "message chiffré, lisible par l'appareil seulement",
    decrypted.toString() === '{"title":"Bonjour"}' && !request.body.includes("Bonjour"),
  );
  const token = /t=([^,]+)/.exec(request.headers.Authorization ?? "")?.[1] ?? "";
  const [header, payload, signature] = token.split(".");
  const point = Buffer.from(vapid.publicKey, "base64url");
  const key = createPublicKey({
    format: "jwk",
    key: {
      kty: "EC",
      crv: "P-256",
      x: point.subarray(1, 33).toString("base64url"),
      y: point.subarray(33).toString("base64url"),
    },
  });
  const claims = JSON.parse(Buffer.from(payload ?? "", "base64url").toString()) as { aud: string };
  check(
    "demande signée pour ce service",
    claims.aud === "https://fcm.googleapis.com" &&
      verify(
        "sha256",
        Buffer.from(`${header}.${payload}`),
        { key, dsaEncoding: "ieee-p1363" },
        Buffer.from(signature ?? "", "base64url"),
      ),
  );
  check(
    "demande : durée de vie d'un jour",
    request.headers.TTL === "86400" && !("Content-Length" in request.headers),
  );
}
check(
  "clés : paire valide, clés mélangées refusées",
  isValidVapidPair(vapid.publicKey, vapid.privateKey) &&
    !isValidVapidPair(generateVAPIDKeys().publicKey, vapid.privateKey) &&
    !isValidVapidPair("x", "y") &&
    !isValidVapidPair(undefined, undefined),
);
check(
  "réponses des services",
  classifyPushResponse(201) === "sent" &&
    classifyPushResponse(404) === "gone" &&
    classifyPushResponse(410) === "gone" &&
    [400, 401, 403, 413].every((status) => classifyPushResponse(status) === "rejected") &&
    [301, 429, 500, 503].every((status) => classifyPushResponse(status) === "unknown"),
);

// --- Passage d'envoi -----------------------------------------------------------------
{
  const finished: string[] = [];
  const batches = [["a", "b", "c", "d", "e", "f"], []];
  const answers = ["unknown", "unknown", "unknown", "gone", "sent", "rejected"] as const;
  let index = 0;
  const run = await sendEmails({
    store: {
      claim: async () => (batches.shift() ?? []).map((emailId) => ({ emailId })),
      finish: async (id, outcome) => {
        finished.push(`${id}:${outcome}`);
      },
    },
    send: async () => ({ outcome: answers[index++] ?? "sent" }),
    maxUnknown: Infinity,
  });
  check(
    "un service en panne ne bloque pas les autres ; un appareil disparu n'est pas un échec",
    run.sent === 1 &&
      run.rejected === 1 &&
      run.postponed === 3 &&
      finished.join() === "d:gone,e:sent,f:rejected",
  );
}

// --- Affichage sur l'appareil ----------------------------------------------------------
{
  const listeners = new Map<string, (event: unknown) => void>();
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  const opened: string[] = [];
  vm.runInNewContext(buildServiceWorker({ fr, en }), {
    self: {
      addEventListener: (type: string, listener: (event: unknown) => void) =>
        listeners.set(type, listener),
      location: { origin: APP },
      registration: {
        showNotification: async (title: string, options: Record<string, unknown>) => {
          shown.push({ title, options });
        },
      },
      clients: {
        openWindow: async (url: string) => {
          opened.push(url);
        },
      },
    },
    navigator: { language: "fr" },
    URL,
    Response,
  });
  const push = async (data: unknown) => {
    let work: Promise<unknown> | undefined;
    listeners.get("push")?.({ data, waitUntil: (promise: Promise<unknown>) => (work = promise) });
    await work;
  };
  const payload = buildPushPayload(claim(), { fr, en });
  await push({ json: () => payload });
  check(
    "notification affichée avec son étiquette",
    shown[0]?.title === "Faille VPN" &&
      shown[0].options.body === "Mes VPN" &&
      shown[0].options.tag === payload.tag,
  );
  await push(null);
  await push({
    json: () => {
      throw new SyntaxError();
    },
  });
  check(
    "message illisible : une notification quand même, exigée par les navigateurs",
    shown.length === 3 && shown[1]?.title === "CyberBrief AI",
  );
  const click = async (url: unknown) => {
    let closed = false;
    let work: Promise<unknown> | undefined;
    listeners.get("notificationclick")?.({
      notification: { data: { url }, close: () => (closed = true) },
      waitUntil: (promise: Promise<unknown>) => (work = promise),
    });
    await work;
    return closed;
  };
  const closed = await click(payload.url);
  await click("https://evil.test/a");
  await click(undefined);
  check(
    "clic : ouvre la page, jamais un autre site",
    closed && opened.join() === `${APP}/fr/actualites/faille-vpn,${APP}/,${APP}/`,
  );
}

console.log(
  `${passed}/${passed + failed} contrôles réussis (notifications sur l'appareil, mocks uniquement)`,
);
process.exit(failed === 0 ? 0 : 1);
