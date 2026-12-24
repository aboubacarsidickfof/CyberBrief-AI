"use server";

import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth/dal";
import { accountPath, authPath, withNextParam } from "@/lib/auth/paths";
import { pricingPath } from "@/lib/content/paths";
import { defaultLocale, isLocale, type Locale } from "@/lib/i18n/config";
import { openPortal, startCheckout, type BillingResult } from "@/server/billing/billing";
import { createBillingGateway, getStripe } from "@/server/billing/stripe";
import { createBillingStore } from "@/server/billing/store";
import { getProOffer } from "@/server/queries/billing";

export type BillingActionState = "idle" | Exclude<BillingResult["status"], "redirect">;

function readLocale(formData: FormData): Locale {
  const locale = String(formData.get("locale"));
  return isLocale(locale) ? locale : defaultLocale;
}

function dependencies() {
  const stripe = getStripe();
  const store = createBillingStore();

  return stripe && store ? { gateway: createBillingGateway(stripe), store } : null;
}

function follow(result: BillingResult): BillingActionState {
  if (result.status === "redirect") {
    redirect(result.url);
  }

  return result.status;
}

/** Le navigateur ne choisit que la périodicité : le prix vient de Stripe. */
export async function subscribeAction(
  _previousState: BillingActionState,
  formData: FormData,
): Promise<BillingActionState> {
  const locale = readLocale(formData);
  const user = await getCurrentUser();

  if (!user?.email) {
    redirect(withNextParam(authPath(locale, "login"), pricingPath(locale)));
  }

  const offer = await getProOffer();
  const price =
    offer.status === "ok"
      ? offer.prices.find(({ interval }) => interval === formData.get("interval"))
      : undefined;
  const deps = dependencies();

  if (!price || !deps) {
    return "unavailable";
  }

  return follow(
    await startCheckout(
      { user: { id: user.id, email: user.email }, priceId: price.id, locale },
      deps,
    ),
  );
}

export async function openPortalAction(
  _previousState: BillingActionState,
  formData: FormData,
): Promise<BillingActionState> {
  const locale = readLocale(formData);
  const user = await getCurrentUser();

  if (!user) {
    redirect(withNextParam(authPath(locale, "login"), accountPath(locale, "settings")));
  }

  const deps = dependencies();

  return deps ? follow(await openPortal(user.id, locale, deps)) : "unavailable";
}
