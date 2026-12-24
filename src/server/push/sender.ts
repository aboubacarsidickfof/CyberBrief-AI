import "server-only";

import { getClientEnv } from "@/lib/env";
import { getServerEnv } from "@/lib/env.server";
import { isPushEndpoint } from "@/lib/validation/push";
import type { SendResult } from "@/server/email/run";

import type { PushClaim, PushPayload } from "./message";
import {
  buildPushRequest,
  classifyPushResponse,
  isValidVapidPair,
  type VapidDetails,
} from "./request";

const TIMEOUT_MS = 5_000;

function getVapidDetails(): VapidDetails | null {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = getServerEnv();

  if (!publicKey || !privateKey || !isValidVapidPair(publicKey, privateKey)) {
    return null;
  }

  const appUrl = getClientEnv().NEXT_PUBLIC_APP_URL;

  return {
    // Contact exigé par les services ; une adresse HTTP n'existe qu'en développement.
    subject: appUrl.startsWith("https://") ? appUrl : "mailto:dev@localhost",
    publicKey,
    privateKey,
  };
}

/** Clé donnée au navigateur. `null` : la carte annonce que ce n'est pas disponible. */
export function getPushPublicKey(): string | null {
  return getVapidDetails()?.publicKey ?? null;
}

export type PushSender = (claim: PushClaim, payload: PushPayload) => Promise<SendResult>;

export function createPushSender(): PushSender | null {
  const vapid = getVapidDetails();

  if (!vapid) {
    return null;
  }

  return async ({ subscription }, payload) => {
    if (!isPushEndpoint(subscription.endpoint)) {
      return { outcome: "gone" };
    }

    // L'adresse d'un appareil est un secret : seul le nom du service est noté.
    const { hostname } = new URL(subscription.endpoint);

    try {
      const { headers, body } = buildPushRequest(subscription, JSON.stringify(payload), vapid);
      const response = await fetch(subscription.endpoint, {
        method: "POST",
        headers,
        body: new Uint8Array(body),
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
      await response.body?.cancel();

      return {
        outcome: classifyPushResponse(response.status),
        reason: `HTTP ${response.status} ${hostname}`,
      };
    } catch {
      return { outcome: "unknown", reason: `network_error ${hostname}` };
    }
  };
}
