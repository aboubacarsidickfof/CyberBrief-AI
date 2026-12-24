import "server-only";

import type { LegalServices } from "@/lib/legal/documents";
import { readLegalIdentity, type LegalIdentity } from "@/lib/legal/identity";
import { getBillingConfig } from "@/server/billing/stripe";
import { isEmailConfigured } from "@/server/email/resend";
import { getPushPublicKey } from "@/server/push/sender";

export type Legal = { identity: LegalIdentity; services: LegalServices; draft: boolean };

/**
 * `null` tant qu'une information manque : les pages et leurs liens n'existent
 * alors pas en ligne. En développement, un brouillon complet reste lisible.
 */
export function getLegal(): Legal | null {
  const { identity, missing } = readLegalIdentity(process.env);

  if (missing.length === 0) {
    return {
      identity,
      draft: false,
      services: {
        payments: getBillingConfig() !== null,
        emails: isEmailConfigured(),
        push: getPushPublicKey() !== null,
      },
    };
  }

  return process.env.NODE_ENV === "development"
    ? { identity, draft: true, services: { payments: true, emails: true, push: true } }
    : null;
}
