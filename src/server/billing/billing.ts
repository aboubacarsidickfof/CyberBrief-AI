import type { Locale } from "@/lib/i18n/config";
import type { SubscriptionStatus, UserRole } from "@/types/database";

/**
 * Abonnements Pro : règles, sans accès réseau. Les dépendances lèvent une
 * exception en cas d'échec ; aucune fonction de ce module n'en laisse sortir.
 */

export type StripeSubscription = {
  id: string;
  status: SubscriptionStatus;
  created: number;
  productId: string | null;
  priceId: string | null;
  periodStart: number | null;
  periodEnd: number | null;
  cancelAt: number | null;
  cancelAtPeriodEnd: boolean;
};

export type SubscriptionState = {
  plan: "free" | "pro";
  status: SubscriptionStatus;
  subscriptionId: string | null;
  priceId: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
};

export type BillingUser = { id: string; email: string };

export type BillingGateway = {
  customerExists: (customerId: string) => Promise<boolean>;
  createCustomer: (user: BillingUser, previousId: string | null) => Promise<string>;
  /** Tous les abonnements du client, terminés compris. */
  listSubscriptions: (customerId: string) => Promise<StripeSubscription[]>;
  expireOpenCheckouts: (customerId: string) => Promise<void>;
  createCheckout: (request: {
    customerId: string;
    priceId: string;
    locale: Locale;
  }) => Promise<string>;
  createPortal: (customerId: string, locale: Locale) => Promise<string>;
  cancelSubscription: (subscriptionId: string) => Promise<void>;
};

export type BillingStore = {
  getCustomerId: (userId: string) => Promise<string | null>;
  /** Retourne le client réellement enregistré (un autre onglet a pu passer avant). */
  saveCustomerId: (
    userId: string,
    customerId: string,
    previousId: string | null,
  ) => Promise<string>;
  getRole: (userId: string) => Promise<UserRole | null>;
  findUserId: (customerId: string) => Promise<string | null>;
  apply: (userId: string, state: SubscriptionState, readAt: Date) => Promise<boolean>;
};

type Dependencies = { gateway: BillingGateway; store: BillingStore };

/** `past_due` garde l'accès : Stripe présente de nouveau le paiement. */
const GRANTING: readonly SubscriptionStatus[] = ["active", "trialing", "past_due"];
const ENDED: readonly SubscriptionStatus[] = ["canceled", "incomplete_expired"];

const toDate = (seconds: number | null) =>
  seconds === null ? null : new Date(seconds * 1000).toISOString();

/** Meilleur abonnement Pro : celui qui ouvre l'accès, sinon le plus récent. */
export function pickState(
  subscriptions: StripeSubscription[],
  productId: string,
): SubscriptionState {
  const [best] = subscriptions
    .filter((entry) => entry.productId === productId)
    .sort(
      (a, b) =>
        Number(GRANTING.includes(b.status)) - Number(GRANTING.includes(a.status)) ||
        b.created - a.created,
    );

  return {
    plan: best && GRANTING.includes(best.status) ? "pro" : "free",
    status: best?.status ?? "canceled",
    subscriptionId: best?.id ?? null,
    priceId: best?.priceId ?? null,
    periodStart: toDate(best?.periodStart ?? null),
    periodEnd: toDate(best?.cancelAt ?? best?.periodEnd ?? null),
    cancelAtPeriodEnd: Boolean(best && (best.cancelAtPeriodEnd || best.cancelAt !== null)),
  };
}

export type BillingInterval = "month" | "year";
export type ProPrice = { id: string; interval: BillingInterval; amount: number; currency: string };

type StripePrice = {
  id: string;
  created: number;
  currency: string;
  unit_amount: number | null;
  recurring: { interval: string; interval_count: number } | null;
};

/** Un prix au mois et un prix à l'an au plus : les derniers créés dans Stripe. */
export function pickPrices(prices: StripePrice[]): ProPrice[] {
  const newestFirst = [...prices].sort((a, b) => b.created - a.created);

  return (["month", "year"] as const).flatMap((interval) => {
    const price = newestFirst.find(
      ({ recurring, unit_amount }) =>
        recurring?.interval === interval && recurring.interval_count === 1 && unit_amount !== null,
    );

    return price && price.unit_amount !== null
      ? [{ id: price.id, interval, amount: price.unit_amount, currency: price.currency }]
      : [];
  });
}

export type BillingResult =
  { status: "redirect"; url: string } | { status: "included" } | { status: "unavailable" };

const UNAVAILABLE: BillingResult = { status: "unavailable" };

function logFailure(operation: string, error: unknown): void {
  const { code, type } = (error ?? {}) as { code?: string; type?: string };
  console.error(`[billing] ${operation} failed`, { code, type });
}

export async function startCheckout(
  { user, priceId, locale }: { user: BillingUser; priceId: string; locale: Locale },
  { gateway, store }: Dependencies,
): Promise<BillingResult> {
  try {
    const role = await store.getRole(user.id);

    if (!role) {
      return UNAVAILABLE;
    }

    const previousId = await store.getCustomerId(user.id);
    const known = previousId !== null && (await gateway.customerExists(previousId));

    if (!known && role !== "free") {
      return { status: "included" };
    }

    const customerId = known
      ? previousId
      : await store.saveCustomerId(
          user.id,
          await gateway.createCustomer(user, previousId),
          previousId,
        );

    // Fermés avant la lecture : un paiement en attente ne peut plus aboutir ensuite.
    await gateway.expireOpenCheckouts(customerId);
    const subscriptions = await gateway.listSubscriptions(customerId);

    if (subscriptions.some(({ status }) => !ENDED.includes(status) && status !== "incomplete")) {
      return { status: "redirect", url: await gateway.createPortal(customerId, locale) };
    }

    if (role !== "free") {
      return { status: "included" };
    }

    return {
      status: "redirect",
      url: await gateway.createCheckout({ customerId, priceId, locale }),
    };
  } catch (error) {
    logFailure("checkout", error);
    return UNAVAILABLE;
  }
}

export async function openPortal(
  userId: string,
  locale: Locale,
  { gateway, store }: Dependencies,
): Promise<BillingResult> {
  try {
    const customerId = await store.getCustomerId(userId);

    return customerId
      ? { status: "redirect", url: await gateway.createPortal(customerId, locale) }
      : UNAVAILABLE;
  } catch (error) {
    logFailure("portal", error);
    return UNAVAILABLE;
  }
}

/**
 * Relit chez Stripe l'état du client et l'enregistre. La date est prise avant
 * la lecture : la base écarte ainsi un état lu avant celui qu'elle a déjà.
 */
export async function syncCustomer(
  customerId: string,
  {
    gateway,
    store,
    productId,
    now = () => new Date(),
  }: Dependencies & { productId: string; now?: () => Date },
): Promise<"ok" | "ignored" | "unavailable"> {
  try {
    const userId = await store.findUserId(customerId);

    if (!userId) {
      return "ignored";
    }

    const readAt = now();
    const subscriptions = await gateway.listSubscriptions(customerId);
    await store.apply(userId, pickState(subscriptions, productId), readAt);

    return "ok";
  } catch (error) {
    logFailure("sync", error);
    return "unavailable";
  }
}

/** Vrai si plus rien ne peut être débité ; sinon le compte ne doit pas être supprimé. */
export async function cancelBeforeDeletion(
  userId: string,
  { gateway, store }: { gateway: BillingGateway | null; store: BillingStore },
): Promise<boolean> {
  try {
    const customerId = await store.getCustomerId(userId);

    if (!customerId) {
      return true;
    }

    if (!gateway) {
      return false;
    }

    if (!(await gateway.customerExists(customerId))) {
      return true;
    }

    await gateway.expireOpenCheckouts(customerId);

    for (const { id, status } of await gateway.listSubscriptions(customerId)) {
      if (!ENDED.includes(status)) {
        await gateway.cancelSubscription(id);
      }
    }

    return true;
  } catch (error) {
    logFailure("cancellation", error);
    return false;
  }
}
