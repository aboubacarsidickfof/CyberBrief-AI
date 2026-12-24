"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";

import { FormAlert } from "@/components/auth/form-alert";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { openPortalAction, subscribeAction } from "@/server/actions/billing";
import type { BillingInterval } from "@/server/billing/billing";

type BillingFormProps = {
  locale: Locale;
  label: string;
  /** Périodicité à souscrire ; absente, le formulaire ouvre l'espace Stripe. */
  interval?: BillingInterval;
  variant?: "primary" | "secondary";
  copy: Dictionary["pricing"]["form"];
};

export function BillingForm({ locale, label, interval, variant, copy }: BillingFormProps) {
  const [state, action, pending] = useActionState(
    interval ? subscribeAction : openPortalAction,
    "idle",
  );

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="locale" value={locale} />
      {interval ? <input type="hidden" name="interval" value={interval} /> : null}
      <button
        type="submit"
        disabled={pending}
        className={buttonVariants({ variant, className: "disabled:opacity-60" })}
      >
        {pending ? copy.pending : label}
      </button>
      {state === "idle" ? null : <FormAlert tone="error">{copy[state]}</FormAlert>}
    </form>
  );
}

const REFRESH_DELAY_MS = 3000;
const REFRESH_LIMIT = 10;

/** Après le paiement : relit la page jusqu'à l'arrivée du message de Stripe. */
export function ActivationRefresh() {
  const router = useRouter();

  useEffect(() => {
    let count = 0;
    const timer = setInterval(() => {
      count += 1;
      router.refresh();

      if (count >= REFRESH_LIMIT) {
        clearInterval(timer);
      }
    }, REFRESH_DELAY_MS);

    return () => clearInterval(timer);
  }, [router]);

  return null;
}
