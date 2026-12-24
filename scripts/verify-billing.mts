import Stripe from "stripe";

import { contentRoutes, pricingPath, switchLocalePath } from "../src/lib/content/paths";
import { formatPrice } from "../src/lib/content/format";
import {
  cancelBeforeDeletion,
  openPortal,
  pickPrices,
  pickState,
  startCheckout,
  syncCustomer,
  type BillingGateway,
  type BillingStore,
  type StripeSubscription,
} from "../src/server/billing/billing";
import { eventCustomerId } from "../src/server/billing/events";

/**
 * Vérification des abonnements (Phase 9) sans réseau ni écriture en base.
 *
 * Exécution : npm run verify:billing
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

const PRODUCT = "prod_pro";
const USER = { id: "11111111-0000-4000-8000-000000000001", email: "ada@example.test" };

function subscription(values: Partial<StripeSubscription> = {}): StripeSubscription {
  return {
    id: "sub_1",
    status: "active",
    created: 100,
    productId: PRODUCT,
    priceId: "price_month",
    periodStart: 1_700_000_000,
    periodEnd: 1_702_592_000,
    cancelAt: null,
    cancelAtPeriodEnd: false,
    ...values,
  };
}

// --- État retenu ---------------------------------------------------------------
for (const [status, plan] of [
  ["active", "pro"],
  ["trialing", "pro"],
  ["past_due", "pro"],
  ["unpaid", "free"],
  ["canceled", "free"],
  ["incomplete", "free"],
  ["incomplete_expired", "free"],
  ["paused", "free"],
] as const) {
  const state = pickState([subscription({ status })], PRODUCT);
  check(`accès : ${status} donne ${plan}`, state.plan === plan && state.status === status);
}
check(
  "état : un ancien abonnement terminé ne masque pas l'actif, quel que soit l'ordre",
  [
    [subscription({ id: "old", status: "canceled", created: 900 }), subscription({ id: "live" })],
    [subscription({ id: "live" }), subscription({ id: "old", status: "canceled", created: 900 })],
  ].every((list) => pickState(list, PRODUCT).subscriptionId === "live"),
);
check(
  "état : un autre produit du même compte Stripe n'ouvre rien",
  pickState([subscription({ productId: "prod_autre" })], PRODUCT).plan === "free",
);
{
  const none = pickState([], PRODUCT);
  check(
    "état : aucun abonnement, accès retiré",
    none.plan === "free" && none.status === "canceled" && none.subscriptionId === null,
  );
}
{
  const state = pickState([subscription({ cancelAt: 1_701_000_000 })], PRODUCT);
  check(
    "annulation à date : signalée, avec sa vraie date de fin",
    state.plan === "pro" &&
      state.cancelAtPeriodEnd &&
      state.periodEnd === new Date(1_701_000_000_000).toISOString(),
  );
}

// --- Prix affichés ---------------------------------------------------------------
{
  const price = (id: string, interval: string, extra = {}) => ({
    id,
    created: 1,
    currency: "eur",
    unit_amount: 900,
    recurring: { interval, interval_count: 1 },
    ...extra,
  });
  const prices = pickPrices([
    price("old", "month"),
    price("new", "month", { created: 5, unit_amount: 1200 }),
    price("quarter", "month", { created: 9, recurring: { interval: "month", interval_count: 3 } }),
    price("tiers", "year", { unit_amount: null }),
    price("year", "year", { unit_amount: 9000 }),
    price("week", "week"),
  ]);
  check(
    "prix : le plus récent au mois, puis à l'an ; le reste est ignoré",
    prices.map((entry) => `${entry.interval} ${entry.id} ${entry.amount}`).join() ===
      "month new 1200,year year 9000",
  );
}
check(
  "prix : devises avec et sans décimales",
  formatPrice(1250, "eur", "en") === "€12.50" &&
    formatPrice(900, "eur", "en") === "€9" &&
    formatPrice(900, "jpy", "en") === "¥900" &&
    formatPrice(900, "eur", "fr").replace(/\s/g, " ") === "9 €",
);

// --- Simulacres -------------------------------------------------------------------
type Options = {
  customerId?: string | null;
  exists?: boolean;
  role?: "free" | "pro" | "business" | "admin" | null;
  subscriptions?: StripeSubscription[];
  owner?: string | null;
  fail?: string;
};

function fakes(options: Options = {}) {
  const calls: string[] = [];
  const step = <T,>(name: string, value: T): T => {
    calls.push(name);

    if (options.fail && name.startsWith(options.fail)) {
      throw new Error("stripe");
    }

    return value;
  };
  const gateway: BillingGateway = {
    customerExists: async (id) => step(`exists ${id}`, options.exists ?? true),
    createCustomer: async (_user, previous) => step(`create ${previous}`, "cus_new"),
    listSubscriptions: async (id) => step(`list ${id}`, options.subscriptions ?? []),
    expireOpenCheckouts: async (id) => step(`expire ${id}`, undefined),
    createCheckout: async ({ customerId, priceId }) =>
      step(`checkout ${customerId} ${priceId}`, "https://checkout.test"),
    createPortal: async (id) => step(`portal ${id}`, "https://portal.test"),
    cancelSubscription: async (id) => step(`cancel ${id}`, undefined),
  };
  const store: BillingStore = {
    getCustomerId: async () =>
      step("customer", options.customerId === undefined ? "cus_1" : options.customerId),
    saveCustomerId: async (_user, id) => step(`save ${id}`, id),
    getRole: async () => step("role", options.role === undefined ? "free" : options.role),
    findUserId: async () => step("owner", options.owner === undefined ? USER.id : options.owner),
    apply: async (userId, state, readAt) =>
      step(`apply ${userId === USER.id} ${state.plan} ${readAt.toISOString()}`, true),
  };

  return { calls, gateway, store };
}

const REQUEST = { user: USER, priceId: "price_month", locale: "fr" as const };

// --- Paiement ---------------------------------------------------------------------
{
  const { calls, ...deps } = fakes({ customerId: null });
  const result = await startCheckout(REQUEST, deps);
  check(
    "paiement : client créé et enregistré avant l'ouverture",
    result.status === "redirect" &&
      result.url === "https://checkout.test" &&
      calls.join() ===
        "role,customer,create null,save cus_new,expire cus_new,list cus_new,checkout cus_new price_month",
  );
}
{
  const { calls, ...deps } = fakes({ subscriptions: [subscription({ status: "past_due" })] });
  const result = await startCheckout(REQUEST, deps);
  check(
    "paiement : déjà abonné, envoyé vers son espace Stripe",
    result.status === "redirect" &&
      result.url === "https://portal.test" &&
      !calls.some((call) => call.startsWith("checkout")) &&
      calls.indexOf("expire cus_1") < calls.indexOf("list cus_1"),
  );
}
{
  const { calls, ...deps } = fakes({ subscriptions: [subscription({ status: "canceled" })] });
  const result = await startCheckout(REQUEST, deps);
  check(
    "paiement : un ancien abonné peut se réabonner",
    result.status === "redirect" && calls.at(-1) === "checkout cus_1 price_month",
  );
}
{
  const { calls, ...deps } = fakes({ exists: false });
  await startCheckout(REQUEST, deps);
  check(
    "paiement : client inconnu de Stripe (passage du mode test au réel) recréé",
    calls.includes("create cus_1") && calls.at(-1) === "checkout cus_new price_month",
  );
}
for (const role of ["pro", "business", "admin"] as const) {
  const { calls, ...deps } = fakes({ role, customerId: null });
  const result = await startCheckout(REQUEST, deps);
  check(
    `paiement : ${role} donné à la main, rien à payer`,
    result.status === "included" && !calls.some((call) => /create|checkout/.test(call)),
  );
}
{
  const { calls, ...deps } = fakes({ role: "pro", subscriptions: [subscription()] });
  const result = await startCheckout(REQUEST, deps);
  check(
    "paiement : abonné Pro envoyé vers son espace Stripe",
    result.status === "redirect" && calls.at(-1) === "portal cus_1",
  );
}
{
  const results = await Promise.all(
    [{ fail: "list" }, { fail: "expire" }, { fail: "customer" }, { role: null }].map((options) =>
      startCheckout(REQUEST, fakes(options)),
    ),
  );
  check(
    "paiement : au moindre doute, aucun paiement ouvert",
    results.every((result) => result.status === "unavailable"),
  );
}

// --- Espace Stripe ------------------------------------------------------------------
{
  const opened = await openPortal(USER.id, "fr", fakes());
  const none = await openPortal(USER.id, "fr", fakes({ customerId: null }));
  const down = await openPortal(USER.id, "fr", fakes({ fail: "portal" }));
  check(
    "espace Stripe : ouvert pour un client, refusé sinon",
    opened.status === "redirect" && none.status === "unavailable" && down.status === "unavailable",
  );
}

// --- Synchronisation ------------------------------------------------------------------
const NOW = new Date("2026-12-24T12:00:00.000Z");
{
  const { calls, ...deps } = fakes({ subscriptions: [subscription()] });
  const result = await syncCustomer("cus_1", { ...deps, productId: PRODUCT, now: () => NOW });
  check(
    "message Stripe : état relu chez Stripe, daté d'avant la lecture",
    result === "ok" && calls.join() === `owner,list cus_1,apply true pro ${NOW.toISOString()}`,
  );
}
{
  const { calls, ...deps } = fakes({ owner: null });
  const result = await syncCustomer("cus_x", { ...deps, productId: PRODUCT, now: () => NOW });
  check("message Stripe : client inconnu ignoré", result === "ignored" && calls.join() === "owner");
}
for (const fail of ["owner", "list", "apply"]) {
  const result = await syncCustomer("cus_1", {
    ...fakes({ fail }),
    productId: PRODUCT,
    now: () => NOW,
  });
  check(`message Stripe : échec (${fail}) signalé pour un nouvel envoi`, result === "unavailable");
}

// --- Suppression du compte ----------------------------------------------------------
{
  const { calls, ...deps } = fakes({
    subscriptions: [
      subscription({ id: "a" }),
      subscription({ id: "b", status: "canceled" }),
      subscription({ id: "c", status: "incomplete_expired" }),
      subscription({ id: "d", status: "unpaid", productId: "prod_autre" }),
    ],
  });
  const result = await cancelBeforeDeletion(USER.id, deps);
  check(
    "suppression : paiements en attente fermés, puis tout abonnement vivant annulé",
    result && calls.join() === "customer,exists cus_1,expire cus_1,list cus_1,cancel a,cancel d",
  );
}
{
  const { calls, ...deps } = fakes({ customerId: null });
  check(
    "suppression : sans client Stripe, rien à annuler",
    (await cancelBeforeDeletion(USER.id, deps)) && calls.join() === "customer",
  );
}
check(
  "suppression : client disparu de Stripe, rien à annuler",
  await cancelBeforeDeletion(USER.id, fakes({ exists: false })),
);
for (const fail of ["customer", "exists", "expire", "list", "cancel"]) {
  check(
    `suppression : refusée si Stripe échoue (${fail})`,
    !(await cancelBeforeDeletion(USER.id, fakes({ fail, subscriptions: [subscription()] }))),
  );
}
{
  const { gateway, store } = fakes();
  const withClient = await cancelBeforeDeletion(USER.id, { store, gateway: null });
  const without = await cancelBeforeDeletion(USER.id, {
    store: fakes({ customerId: null }).store,
    gateway: null,
  });
  check(
    "suppression : Stripe non configuré, refusée seulement pour un client",
    gateway !== null && !withClient && without,
  );
}

// --- Messages signés ------------------------------------------------------------------
{
  const stripe = new Stripe("sk_test_verification");
  const secret = "whsec_verification";
  const payload = JSON.stringify({
    id: "evt_1",
    object: "event",
    type: "customer.subscription.updated",
    data: { object: { id: "sub_1", customer: "cus_1" } },
  });
  const header = stripe.webhooks.generateTestHeaderString({ payload, secret });
  const old = stripe.webhooks.generateTestHeaderString({
    payload,
    secret,
    timestamp: Math.floor(Date.now() / 1000) - 3600,
  });
  const read = (body: string, signature: string) => {
    try {
      return eventCustomerId(stripe.webhooks.constructEvent(body, signature, secret));
    } catch {
      return "refusé";
    }
  };
  check("signature : message authentique accepté", read(payload, header) === "cus_1");
  check(
    "signature : corps modifié, signature absente ou trop ancienne refusés",
    read(payload.replace("cus_1", "cus_2"), header) === "refusé" &&
      read(payload, "") === "refusé" &&
      read(payload, old) === "refusé",
  );
  const event = (type: string, customer: unknown) =>
    eventCustomerId({ type, data: { object: { customer } } } as never);
  check(
    "messages : paiement et abonnement suivis, le reste ignoré",
    event("checkout.session.completed", "cus_1") === "cus_1" &&
      event("customer.subscription.deleted", { id: "cus_1" }) === "cus_1" &&
      event("invoice.paid", "cus_1") === null &&
      event("checkout.session.completed", null) === null,
  );
}

// --- Adresses -----------------------------------------------------------------------
check(
  "tarifs : une adresse par langue",
  pricingPath("fr") === "/fr/tarifs" &&
    pricingPath("en") === "/en/pricing" &&
    contentRoutes.pricing.fr === "/tarifs" &&
    switchLocalePath("/fr/tarifs", "en") === "/en/pricing",
);

console.log(`${passed}/${passed + failed} contrôles réussis (abonnements, mocks uniquement)`);

if (failed > 0) {
  process.exitCode = 1;
}
