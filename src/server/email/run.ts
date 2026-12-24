/** Cœur de l'envoi des e-mails et des notifications, sans réseau. */

/**
 * `postponed` : refus certain, rien n'est parti (quota, clé, domaine).
 * `unknown` : l'e-mail est peut-être parti, seule la même clé peut le renvoyer.
 * `gone` : destinataire disparu, à oublier ; ce n'est pas un échec.
 */
export type SendOutcome = "sent" | "rejected" | "postponed" | "unknown" | "gone";
export type SendResult = { outcome: SendOutcome; reason?: string };

/** `emailId` sert de clé d'idempotence. */
export type EmailStore<Claim extends { emailId: string }> = {
  /** Prochains e-mails à envoyer, réservés pour ce passage. */
  claim(): Promise<Claim[]>;
  finish(emailId: string, outcome: "sent" | "rejected" | "released" | "gone"): Promise<void>;
};

export type EmailRun = { sent: number; rejected: number; postponed: number; reason?: string };

/** Une réponse incertaine isolée ne doit pas bloquer les autres lecteurs. */
const DEFAULT_MAX_UNKNOWN = 3;

export async function sendEmails<Claim extends { emailId: string }>(deps: {
  store: EmailStore<Claim>;
  send: (claim: Claim) => Promise<SendResult>;
  /** Passé cette heure, le reste part au passage suivant. */
  deadline?: number;
  /** Réponses incertaines avant d'arrêter le passage. */
  maxUnknown?: number;
  now?: () => number;
}): Promise<EmailRun> {
  const {
    store,
    send,
    deadline = Infinity,
    maxUnknown = DEFAULT_MAX_UNKNOWN,
    now = Date.now,
  } = deps;
  const run: EmailRun = { sent: 0, rejected: 0, postponed: 0 };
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

      if (outcome === "gone") {
        await store.finish(claim.emailId, outcome);
        continue;
      }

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
        stopped = unknown >= maxUnknown;
      }
    }
  }

  return run;
}

/** La newsletter attend si des alertes n'ont pas pu partir (quota, panne, délai). */
export async function runInOrder(
  alerts: () => Promise<EmailRun>,
  newsletter: () => Promise<EmailRun>,
): Promise<{ alerts: EmailRun; newsletter: EmailRun | null }> {
  const first = await alerts();
  return { alerts: first, newsletter: first.postponed === 0 ? await newsletter() : null };
}
