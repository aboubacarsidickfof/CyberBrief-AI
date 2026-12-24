import type { CriticalityLevel } from "@/types/database";

/** Cœur de l'envoi des e-mails d'alerte, sans réseau. */

/** Un e-mail réservé en base ; `emailId` sert de clé d'idempotence. */
export type AlertEmailClaim = {
  emailId: string;
  email: string;
  locale: string;
  unsubscribeToken: string;
  total: number;
  articles: {
    slug: string;
    title: string;
    criticality: CriticalityLevel | null;
    alert: string | null;
  }[];
};

/**
 * `postponed` : refus certain, rien n'est parti (quota, clé, domaine).
 * `unknown` : l'e-mail est peut-être parti, seule la même clé peut le renvoyer.
 */
export type SendOutcome = "sent" | "rejected" | "postponed" | "unknown";
export type SendResult = { outcome: SendOutcome; reason?: string };

export type AlertEmailStore = {
  /** Prochains e-mails à envoyer, réservés pour ce passage. */
  claim(): Promise<AlertEmailClaim[]>;
  finish(emailId: string, outcome: "sent" | "rejected" | "released"): Promise<void>;
};

export type AlertEmailRun = { sent: number; rejected: number; postponed: number; reason?: string };

/** n8n attend 90 secondes et l'hébergeur 60 : le reste part au passage suivant. */
const MAX_RUN_MS = 40_000;
/** Une réponse incertaine isolée ne doit pas bloquer les autres lecteurs. */
const MAX_UNKNOWN = 3;

export async function sendAlertEmails(deps: {
  store: AlertEmailStore;
  send: (claim: AlertEmailClaim) => Promise<SendResult>;
  now?: () => number;
}): Promise<AlertEmailRun> {
  const { store, send, now = Date.now } = deps;
  const run: AlertEmailRun = { sent: 0, rejected: 0, postponed: 0 };
  const deadline = now() + MAX_RUN_MS;
  let unknown = 0;
  let stopped = false;

  while (!stopped) {
    const claims = await store.claim();

    if (claims.length === 0) {
      break;
    }

    for (const claim of claims) {
      stopped ||= now() > deadline;

      if (stopped) {
        run.postponed += 1;
        await store.finish(claim.emailId, "released");
        continue;
      }

      const { outcome, reason } = await send(claim);

      if (outcome !== "sent" && reason) {
        run.reason = reason;
      }

      if (outcome === "sent" || outcome === "rejected") {
        run[outcome] += 1;
        await store.finish(claim.emailId, outcome);
        continue;
      }

      run.postponed += 1;

      if (outcome === "postponed") {
        stopped = true;
        await store.finish(claim.emailId, "released");
      } else {
        unknown += 1;
        stopped = unknown >= MAX_UNKNOWN;
      }
    }
  }

  return run;
}
