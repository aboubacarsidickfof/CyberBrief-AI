"use client";

import { useEffect, useState } from "react";

import { FormAlert } from "@/components/auth/form-alert";
import { buttonVariants } from "@/components/ui/button";
import type { Dictionary } from "@/lib/i18n/types";
import { detectInstallPlatform } from "@/lib/pwa/platform";
import { createPushSubscription, getPushSubscription, getPushSupport } from "@/lib/pwa/push-client";
import { checkPushAction, deletePushAction, savePushAction } from "@/server/actions/push";

type PushCardProps = {
  /** `null` : le site n'a pas de clés d'envoi. */
  publicKey: string | null;
  alertsHref: string;
  copy: Dictionary["push"];
};

type State = "loading" | "on" | "off" | "denied" | "install" | "missing";
type ErrorCode = keyof Dictionary["push"]["errors"];

/** État réel de cet appareil : support, autorisation, puis abonnement côté site. */
async function readState(publicKey: string): Promise<State> {
  const support = getPushSupport();

  if (support === "missing") {
    const platform = detectInstallPlatform(navigator.userAgent, navigator.maxTouchPoints);
    const installed = window.matchMedia("(display-mode: standalone)").matches;
    return platform === "ios" && !installed ? "install" : "missing";
  }

  if (support === "denied") {
    return "denied";
  }

  const subscription = await getPushSubscription(publicKey);

  return subscription && (await checkPushAction(subscription.endpoint)) === "ok" ? "on" : "off";
}

export function PushCard({ publicKey, alertsHref, copy }: PushCardProps) {
  const [state, setState] = useState<State>("loading");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);

  useEffect(() => {
    let current = true;

    if (publicKey) {
      readState(publicKey)
        .catch((): State => "off")
        .then((next) => {
          if (current) {
            setState(next);
          }
        });
    }

    return () => {
      current = false;
    };
  }, [publicKey]);

  async function enable(key: string): Promise<void> {
    // À demander avant toute autre attente : Safari exige un geste du lecteur.
    const permission = await Notification.requestPermission();

    if (permission !== "granted") {
      setState(permission === "denied" ? "denied" : "off");
      return;
    }

    const { registration, subscription } = await createPushSubscription(key);
    const result = await savePushAction(JSON.stringify(subscription));

    if (result !== "ok") {
      await subscription.unsubscribe();
      setError(result === "inactive" ? "unavailable" : result);
      return;
    }

    setState("on");
    await registration.showNotification(copy.readyTitle, {
      body: copy.readyText,
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: "ready",
      data: { url: alertsHref },
    });
  }

  async function disable(key: string): Promise<void> {
    const subscription = await getPushSubscription(key);
    const result = subscription ? await deletePushAction(subscription.endpoint) : "ok";

    if (result === "signed_out" || result === "unavailable") {
      setError(result);
      return;
    }

    await subscription?.unsubscribe();
    setState("off");
  }

  async function run(change: (key: string) => Promise<void>): Promise<void> {
    if (!publicKey || pending) {
      return;
    }

    setPending(true);
    setError(null);

    try {
      await change(publicKey);
    } catch {
      setError("browser");
    } finally {
      setPending(false);
    }
  }

  if (!publicKey) {
    return <p className="text-muted mt-2 text-sm">{copy.unavailable}</p>;
  }

  return (
    <>
      <p className="text-muted mt-2 max-w-2xl text-sm leading-relaxed">{copy.text}</p>
      <div className="mt-5 space-y-4" aria-live="polite">
        {state === "loading" ? <p className="text-muted text-sm">{copy.loading}</p> : null}
        {state === "denied" || state === "install" || state === "missing" ? (
          <p className="text-sm leading-relaxed">{copy.help[state]}</p>
        ) : null}
        {state === "on" ? <FormAlert tone="success">{copy.active}</FormAlert> : null}
        {error ? <FormAlert tone="error">{copy.errors[error]}</FormAlert> : null}
        {state === "on" || state === "off" ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => void run(state === "on" ? disable : enable)}
            className={buttonVariants({
              variant: state === "on" ? "secondary" : "primary",
              className: "disabled:opacity-60",
            })}
          >
            {pending ? copy.pending : state === "on" ? copy.disable : copy.enable}
          </button>
        ) : null}
      </div>
    </>
  );
}
