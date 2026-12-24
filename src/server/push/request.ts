import { createECDH } from "node:crypto";

import { generateRequestDetails } from "web-push";

import type { PushDevice } from "@/lib/validation/push";
import type { SendOutcome } from "@/server/email/run";

/** Comme les notifications elles-mêmes, un message n'a plus d'intérêt après un jour. */
const TTL_SECONDS = 24 * 60 * 60;

export type VapidDetails = { subject: string; publicKey: string; privateKey: string };

/** La clé publique doit venir de la clé privée, sinon tous les envois seraient refusés. */
export function isValidVapidPair(publicKey?: string, privateKey?: string): boolean {
  if (!publicKey || !privateKey) {
    return false;
  }

  try {
    const pair = createECDH("prime256v1");
    pair.setPrivateKey(Buffer.from(privateKey, "base64url"));
    return pair.getPublicKey().toString("base64url") === publicKey;
  } catch {
    return false;
  }
}

/** Message chiffré pour l'appareil et signé pour son service, prêt pour `fetch`. */
export function buildPushRequest(
  subscription: PushDevice,
  payload: string,
  vapidDetails: VapidDetails,
): { headers: Record<string, string>; body: Buffer } {
  const { headers, body } = generateRequestDetails(subscription, payload, {
    vapidDetails,
    TTL: TTL_SECONDS,
  });

  return {
    // `fetch` calcule lui-même la longueur.
    headers: Object.fromEntries(
      Object.entries(headers)
        .filter(([name]) => name !== "Content-Length")
        .map(([name, value]) => [name, String(value)]),
    ),
    body,
  };
}

/** Sens d'une réponse (RFC 8030). `gone` : l'appareil n'est plus abonné. */
export function classifyPushResponse(status: number): SendOutcome {
  if (status >= 200 && status < 300) {
    return "sent";
  }

  if (status === 404 || status === 410) {
    return "gone";
  }

  return status >= 400 && status < 500 && status !== 429 ? "rejected" : "unknown";
}
