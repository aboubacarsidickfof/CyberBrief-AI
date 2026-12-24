import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { createAutomationSignature } from "../src/lib/automation/hmac";
import { newsletterConfirmPath, switchLocalePath, unsubscribePath } from "../src/lib/content/paths";
import { parseEmailFrequency, parseUnsubscribeToken } from "../src/lib/validation/emails";
import en from "../src/messages/en.json";
import fr from "../src/messages/fr.json";
import { parseConfirmationToken, parseNewsletterForm } from "../src/lib/validation/newsletter";
import { buildAlertEmail, type AlertEmailClaim } from "../src/server/email/alert-message";
import {
  buildConfirmationEmail,
  buildNewsletterEmail,
  type NewsletterClaim,
} from "../src/server/email/newsletter-message";
import { runInOrder, sendEmails, type EmailStore, type SendOutcome } from "../src/server/email/run";
import { requestSubscription } from "../src/server/newsletter/subscription";
import { classifyResponse, isValidSender } from "../src/server/email/outcome";

/**
 * Vérification des e-mails d'alerte et de la newsletter (Phase 9) sans réseau ni écriture en base.
 *
 * Exécution : npm run verify:emails
 */

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean): void {
  if (condition) {
    passed += 1;
    return;
  }

  failed += 1;
  console.error(`✗ ${name}`);
}

const TOKEN = "22222222-0000-4000-8000-000000000001";
const APP = "https://app.example";

function claim(id: string, values: Partial<AlertEmailClaim> = {}): AlertEmailClaim {
  return {
    emailId: id,
    email: "ada@example.test",
    locale: "fr",
    unsubscribeToken: TOKEN,
    total: 1,
    articles: [
      { slug: "faille-vpn", title: "Faille VPN", criticality: "critical", alert: "Mes VPN" },
    ],
    ...values,
  };
}

// --- Message ---------------------------------------------------------------------
{
  const message = buildAlertEmail(claim("a"), { fr, en }, APP);
  check(
    "message : un article, son titre en objet et son lien",
    message.to === "ada@example.test" &&
      message.html.includes('name="viewport"') &&
      message.subject === "Faille VPN" &&
      [message.html, message.text].every(
        (body) => body.includes(`${APP}/fr/actualites/faille-vpn`) && body.includes("Mes VPN"),
      ),
  );
  check(
    "message : désinscription visible et en un clic",
    message.html.includes(`${APP}/fr/desinscription?token=${TOKEN}`) &&
      message.text.includes(`${APP}/fr/desinscription?token=${TOKEN}`) &&
      message.headers["List-Unsubscribe"] ===
        `<${APP}/api/v1/email/unsubscribe?token=${TOKEN}&lang=fr>` &&
      message.headers["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click",
  );
}
{
  const hostile = claim("a", {
    articles: [
      {
        slug: 'x"><script>',
        title: "<img src=x onerror=1>\r\nBcc: x@y.z",
        criticality: null,
        alert: "<b>&",
      },
    ],
  });
  const message = buildAlertEmail(hostile, { fr, en }, APP);
  check(
    "message : contenu échappé, objet sur une ligne",
    !/<img|<script|<b>&/.test(message.html) && !/[\r\n]/.test(message.subject),
  );
}
{
  const many = Array.from({ length: 23 }, (_, index) => ({
    slug: `n${index}`,
    title: `Titre ${index}`,
    criticality: "low" as const,
    alert: null,
  }));
  const message = buildAlertEmail(
    claim("a", { locale: "en", total: 23, articles: many }),
    { fr, en },
    APP,
  );
  check(
    "message : 20 articles au plus, puis un lien vers les autres, en anglais",
    message.subject.includes("23") &&
      message.html.includes("/en/news/n19") &&
      !message.html.includes("/en/news/n20") &&
      message.html.includes(`${APP}/en/dashboard/notifications`) &&
      message.html.includes("/en/unsubscribe?token="),
  );
  check(
    "message : langue inconnue, français",
    buildAlertEmail(claim("a", { locale: "de" }), { fr, en }, APP).html.includes("/fr/actualites/"),
  );
}

// --- Réponses de Resend ----------------------------------------------------------
for (const [status, name, expected] of [
  [200, "", "sent"],
  [409, "invalid_idempotent_request", "sent"],
  [409, "concurrent_idempotent_requests", "unknown"],
  [429, "daily_quota_exceeded", "postponed"],
  [429, "monthly_quota_exceeded", "postponed"],
  [429, "rate_limit_exceeded", "postponed"],
  [401, "missing_api_key", "postponed"],
  [403, "validation_error", "postponed"],
  [400, "validation_error", "rejected"],
  [422, "missing_required_field", "rejected"],
  [500, "application_error", "unknown"],
  [503, "service_unavailable", "unknown"],
] as const) {
  check(`Resend : ${status} ${name} → ${expected}`, classifyResponse(status, name) === expected);
}
check(
  "expéditeur : adresse seule ou avec nom, sinon refusé",
  isValidSender("a@b.fr") &&
    isValidSender("CyberBrief AI <alertes@cyberbrief.example>") &&
    !isValidSender("CyberBrief AI") &&
    !isValidSender("X <a@b.fr>\nBcc: c@d.fr"),
);

// --- Passage ---------------------------------------------------------------------
function fakes(batches: AlertEmailClaim[][], outcomes: Record<string, SendOutcome> = {}) {
  const calls: string[] = [];
  const queue = [...batches];
  const store: EmailStore<AlertEmailClaim> = {
    claim: async () => queue.shift() ?? [],
    finish: async (id, outcome) => {
      calls.push(`${outcome} ${id}`);
    },
  };
  const send = async (entry: AlertEmailClaim) => {
    calls.push(`send ${entry.emailId}`);
    return { outcome: outcomes[entry.emailId] ?? "sent", reason: "motif" } as const;
  };

  return { calls, store, send };
}

{
  const { calls, ...deps } = fakes([[claim("a"), claim("b")], [claim("c")]], { b: "rejected" });
  const result = await sendEmails(deps);
  check(
    "passage : tous les lots, une adresse refusée n'arrête rien",
    calls.join() === "send a,sent a,send b,rejected b,send c,sent c" &&
      result.sent === 2 &&
      result.rejected === 1 &&
      result.postponed === 0,
  );
}
{
  const { calls, ...deps } = fakes([[claim("a"), claim("b"), claim("c")], [claim("d")]], {
    b: "postponed",
  });
  const result = await sendEmails(deps);
  check(
    "passage : quota atteint, arrêt et lots libérés",
    calls.join() === "send a,sent a,send b,released b,released c" &&
      result.sent === 1 &&
      result.postponed === 2 &&
      result.reason === "motif",
  );
}
{
  const { calls, ...deps } = fakes([[claim("a"), claim("b")]], { a: "unknown" });
  const result = await sendEmails(deps);
  check(
    "passage : réponse incertaine, le lot garde sa clé et n'en bloque pas un autre",
    calls.join() === "send a,send b,sent b" && result.sent === 1 && result.postponed === 1,
  );
}
{
  const { calls, ...deps } = fakes([["a", "b", "c", "d"].map((id) => claim(id))], {
    a: "unknown",
    b: "unknown",
    c: "unknown",
  });
  const result = await sendEmails(deps);
  check(
    "passage : service en panne, arrêt après trois essais",
    calls.join() === "send a,send b,send c,released d" && result.postponed === 4,
  );
}
{
  let clock = 0;
  const { calls, ...deps } = fakes([[claim("a"), claim("b")], [claim("c")]]);
  const result = await sendEmails({
    ...deps,
    deadline: 40_000,
    now: () => {
      clock += 25_000;
      return clock;
    },
  });
  check(
    "passage : arrêt avant le délai de n8n, le reste est libéré",
    calls.includes("released b") && !calls.includes("send c") && result.postponed === 1,
  );
}

// --- Saisie ------------------------------------------------------------------------
function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}
check(
  "réglage : quatre choix, rien d'autre",
  ["none", "instant", "daily", "weekly"].every(
    (frequency) => parseEmailFrequency(form({ frequency })) === frequency,
  ) &&
    parseEmailFrequency(form({ frequency: "hourly" })) === null &&
    parseEmailFrequency(form({})) === null,
);
check(
  "désinscription : jeton vérifié avant tout accès à la base",
  parseUnsubscribeToken(TOKEN) === TOKEN &&
    parseUnsubscribeToken("' or 1=1") === null &&
    parseUnsubscribeToken(null) === null &&
    parseUnsubscribeToken([TOKEN, TOKEN]) === null,
);
check(
  "désinscription : une adresse par langue",
  unsubscribePath("fr") === "/fr/desinscription" &&
    newsletterConfirmPath("en") === "/en/confirm-newsletter" &&
    switchLocalePath("/en/confirm-newsletter", "fr") === "/fr/confirmer-newsletter" &&
    unsubscribePath("en") === "/en/unsubscribe" &&
    switchLocalePath("/fr/desinscription", "en") === "/en/unsubscribe",
);

// --- Newsletter : messages ----------------------------------------------------------
function issue(values: Partial<NewsletterClaim> = {}): NewsletterClaim {
  return {
    emailId: "n",
    email: "ada@example.test",
    locale: "fr",
    unsubscribeToken: TOKEN,
    articles: [
      {
        slug: "faille-vpn",
        title: "Faille <VPN>",
        criticality: "high",
        summary: "mot ".repeat(200),
      },
      { slug: "autre", title: "Autre", criticality: null, summary: null },
    ],
    ...values,
  };
}
{
  const message = buildNewsletterEmail(issue(), { fr, en }, APP);
  check(
    "newsletter : articles, résumé abrégé et contenu échappé",
    message.subject.includes("Faille <VPN>") &&
      message.html.includes("Faille &lt;VPN&gt;") &&
      message.html.includes(`${APP}/fr/actualites/autre`) &&
      message.text.includes("mot…") &&
      message.text.length < 1500,
  );
  check(
    "newsletter : désinscription propre à la newsletter",
    message.html.includes(`/fr/desinscription?token=${TOKEN}&amp;list=newsletter`) &&
      message.headers["List-Unsubscribe"] ===
        `<${APP}/api/v1/email/unsubscribe?token=${TOKEN}&lang=fr&list=newsletter>` &&
      message.headers["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click",
  );
  check(
    "newsletter : version anglaise",
    buildNewsletterEmail(issue({ locale: "en" }), { fr, en }, APP).html.includes("/en/news/autre"),
  );
}
{
  const message = buildConfirmationEmail("ada@example.test", "en", "jeton", { fr, en }, APP);
  check(
    "confirmation : un lien vers la page, sans désinscription",
    message.html.includes(`${APP}/en/confirm-newsletter?token=jeton`) &&
      message.text.includes(`${APP}/en/confirm-newsletter?token=jeton`) &&
      Object.keys(message.headers).length === 0,
  );
}

// --- Newsletter : inscription ---------------------------------------------------------
{
  const parsed = parseNewsletterForm(form({ email: " Ada@Example.TEST ", locale: "en" }));
  check(
    "inscription : adresse normalisée, langue du site",
    parsed?.email === "ada@example.test" && parsed.locale === "en",
  );
  check(
    "inscription : saisies refusées",
    [
      { email: "ada", locale: "fr" },
      { email: "", locale: "fr" },
      { email: "a@b.fr", locale: "de" },
    ].every((values) => parseNewsletterForm(form(values)) === null),
  );
  check(
    "confirmation : jeton vérifié avant la base",
    parseConfirmationToken("a".repeat(43)) !== null &&
      [undefined, "court", "a".repeat(44), "'".repeat(43), ["a".repeat(43)]].every(
        (value) => parseConfirmationToken(value) === null,
      ),
  );
}
{
  const attempt = async (answer: "send" | "skip" | "limited", outcome: SendOutcome = "sent") => {
    const calls: string[] = [];
    const deferred: (() => Promise<void>)[] = [];
    const result = await requestSubscription(
      { email: "ada@example.test", locale: "fr" },
      {
        visitorHash: "v",
        repository: {
          request: async ({ tokenHash }) => {
            calls.push(`request ${tokenHash.length}`);
            return answer;
          },
          release: async () => {
            calls.push("release");
          },
        },
        send: async (token) => {
          calls.push(`send ${parseConfirmationToken(token) !== null}`);
          return { outcome };
        },
        defer: (task) => deferred.push(task),
      },
    );
    const before = calls.join();
    for (const task of deferred) await task();
    return { result, before, after: calls.join() };
  };

  const sent = await attempt("send");
  const known = await attempt("skip");
  check(
    "inscription : même réponse avant tout envoi, adresse connue ou non",
    sent.result === "ok" && known.result === "ok" && sent.before === known.before,
  );
  check(
    "inscription : seule l'empreinte du jeton va en base",
    sent.after === "request 64,send true" && known.after === "request 64",
  );
  check(
    "inscription : e-mail non parti, nouvelle demande permise",
    (await attempt("send", "postponed")).after.endsWith("release"),
  );
  const limited = await attempt("limited");
  check(
    "inscription : trop de demandes",
    limited.result === "limited" && !limited.after.includes("send"),
  );
}

// --- Ordre des envois ------------------------------------------------------------------
{
  const run = (postponed: number) => async () => ({ sent: 1, rejected: 0, postponed });
  const after = await runInOrder(run(0), run(0));
  const blocked = await runInOrder(run(1), run(0));
  check(
    "envoi : la newsletter passe après les alertes, et attend si elles sont bloquées",
    after.newsletter?.sent === 1 && blocked.newsletter === null,
  );
}

// --- Workflow n8n ------------------------------------------------------------------
{
  const workflow = JSON.parse(
    readFileSync("automation/n8n/cyberbrief-alert-emails.json", "utf8"),
  ) as {
    active: boolean;
    nodes: {
      name: string;
      type: string;
      parameters: {
        jsCode?: string;
        options?: { timeout?: number };
        rule?: { interval: { minutesInterval: number }[] };
      };
    }[];
    connections: Record<string, { main: { node: string }[][] }>;
  };
  const [schedule, code, http] = workflow.nodes;
  const [output] = new Function("require", "$env", "items", code?.parameters.jsCode ?? "")(
    createRequire(import.meta.url),
    { AUTOMATION_WEBHOOK_SECRET: "secret", CYBERBRIEF_APP_URL: "https://app.example/" },
    [{ json: {} }],
  ) as { json: { rawBody: string; headers: Record<string, string>; targetUrl: string } }[];
  const signed = output?.json;
  check(
    "workflow : inactif, toutes les 15 minutes, relié et signé",
    !workflow.active &&
      schedule?.parameters.rule?.interval[0]?.minutesInterval === 15 &&
      workflow.connections[schedule.name]?.main[0]?.[0]?.node === code?.name &&
      workflow.connections[code?.name ?? ""]?.main[0]?.[0]?.node === http?.name &&
      (http?.parameters.options?.timeout ?? 0) >= 60_000 &&
      signed?.targetUrl === "https://app.example/api/v1/automation/alert-emails" &&
      signed.rawBody === "{}" &&
      createAutomationSignature("secret", signed.headers["X-CyberBrief-Timestamp"] ?? "", "{}") ===
        signed.headers["X-CyberBrief-Signature"],
  );
}

console.log(`${passed}/${passed + failed} contrôles réussis (e-mails, mocks uniquement)`);

if (failed > 0) {
  process.exitCode = 1;
}
