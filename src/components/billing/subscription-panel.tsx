import "server-only";

import Link from "next/link";

import { FormAlert } from "@/components/auth/form-alert";
import { ActivationRefresh, BillingForm } from "@/components/billing/billing-form";
import { buttonVariants } from "@/components/ui/button";
import type { CurrentUser } from "@/lib/auth/dal";
import { fillTemplate, formatContentDate } from "@/lib/content/format";
import { pricingPath } from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { getAccountSubscription, type AccountSubscription } from "@/server/queries/billing";

type SubscriptionPanelProps = {
  locale: Locale;
  dict: Dictionary;
  user: CurrentUser;
  /** Retour de la page de paiement : n'ouvre aucun droit, affiche seulement un message. */
  returning: boolean;
};

export async function SubscriptionPanel({ locale, dict, user, returning }: SubscriptionPanelProps) {
  const subscription = await getAccountSubscription(user.id);
  const copy = dict.dashboard.settings.subscription;

  if (!subscription) {
    return (
      <p role="alert" className="text-muted text-sm">
        {copy.loadError}
      </p>
    );
  }

  const subscribed = subscription.plan === "pro";

  return (
    <div className="space-y-4">
      {returning ? (
        <FormAlert tone="success">{subscribed ? copy.activated : copy.activating}</FormAlert>
      ) : null}
      {returning && !subscribed ? <ActivationRefresh /> : null}
      <p className="text-sm">{describe(subscription, user, locale, dict)}</p>
      <div className="flex flex-wrap items-start gap-3">
        {user.role === "free" && !subscribed && !returning ? (
          <Link href={pricingPath(locale)} className={buttonVariants()}>
            {copy.seePlans}
          </Link>
        ) : null}
        {subscription.stripe_customer_id ? (
          <BillingForm
            locale={locale}
            label={copy.manage}
            variant="secondary"
            copy={dict.pricing.form}
          />
        ) : null}
      </div>
    </div>
  );
}

function describe(
  subscription: AccountSubscription,
  user: CurrentUser,
  locale: Locale,
  dict: Dictionary,
): string {
  const copy = dict.dashboard.settings.subscription;

  if (subscription.plan === "pro") {
    const date = formatContentDate(subscription.current_period_end, locale) ?? "—";

    if (subscription.status === "past_due") {
      return copy.pastDue;
    }

    return fillTemplate(subscription.cancel_at_period_end ? copy.ends : copy.renews, { date });
  }

  if (user.role !== "free") {
    return fillTemplate(copy.granted, { role: dict.auth.roles[user.role] });
  }

  return subscription.status === "unpaid" || subscription.status === "paused"
    ? copy.suspended
    : copy.free;
}
