import { createHash, randomBytes } from "node:crypto";

import type { Locale } from "@/lib/i18n/config";
import type { SendResult } from "@/server/email/run";

/** Inscription à la newsletter : règles, sans accès réseau. */

export type SubscriptionRepository = {
  /** `skip` : déjà inscrit ou demande trop récente, à ne pas révéler. */
  request(input: {
    email: string;
    locale: Locale;
    tokenHash: string;
    visitorHash: string;
  }): Promise<"send" | "skip" | "limited">;
  /** L'e-mail n'est pas parti : permet une nouvelle demande aussitôt. */
  release(tokenHash: string): Promise<void>;
};

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/**
 * `defer` exécute l'envoi après la réponse : ni le texte ni le délai ne disent
 * si l'adresse était déjà inscrite.
 */
export async function requestSubscription(
  input: { email: string; locale: Locale },
  deps: {
    visitorHash: string;
    repository: SubscriptionRepository;
    send: (token: string) => Promise<SendResult>;
    defer: (task: () => Promise<void>) => void;
  },
): Promise<"ok" | "limited"> {
  const { repository, visitorHash, send, defer } = deps;
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const answer = await repository.request({ ...input, tokenHash, visitorHash });

  if (answer === "send") {
    defer(async () => {
      const { outcome, reason } = await send(token);

      if (outcome !== "sent") {
        console.error("[newsletter] confirmation not sent", { reason });
        await repository.release(tokenHash);
      }
    });
  }

  return answer === "limited" ? "limited" : "ok";
}
