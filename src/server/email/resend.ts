import "server-only";

import { getServerEnv } from "@/lib/env.server";

import type { SendResult } from "./alert-emails";
import type { EmailMessage } from "./message";
import { classifyResponse, isValidSender } from "./outcome";

const ENDPOINT = "https://api.resend.com/emails";
const TIMEOUT_MS = 10_000;
/** Resend accepte 10 requêtes par seconde pour toute l'équipe. */
const MIN_INTERVAL_MS = 125;

function getConfig(): { apiKey: string; from: string } | null {
  const { RESEND_API_KEY: apiKey, EMAIL_FROM: from } = getServerEnv();
  return apiKey && from && isValidSender(from) ? { apiKey, from } : null;
}

/** Sans clé ni expéditeur valide, le site annonce que les e-mails ne sont pas disponibles. */
export function isEmailConfigured(): boolean {
  return getConfig() !== null;
}

export type EmailSender = (message: EmailMessage, idempotencyKey: string) => Promise<SendResult>;

export function createEmailSender(): EmailSender | null {
  const config = getConfig();

  if (!config) {
    return null;
  }

  async function post(message: EmailMessage, idempotencyKey: string): Promise<SendResult> {
    try {
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config!.apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({ from: config!.from, ...message }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });

      if (response.ok) {
        return { outcome: "sent" };
      }

      const body: unknown = await response.json().catch(() => null);
      const name =
        body && typeof body === "object" && "name" in body ? String(body.name).slice(0, 80) : "";

      // Le message de Resend peut citer l'adresse du lecteur : seul le code est gardé.
      return {
        outcome: classifyResponse(response.status, name),
        reason: `HTTP ${response.status} ${name}`.trim(),
      };
    } catch {
      return { outcome: "unknown", reason: "network_error" };
    }
  }

  return async (message, idempotencyKey) => {
    const [result] = await Promise.all([
      post(message, idempotencyKey),
      new Promise((resolve) => setTimeout(resolve, MIN_INTERVAL_MS)),
    ]);
    return result;
  };
}
