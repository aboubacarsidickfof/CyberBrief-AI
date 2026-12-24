import { z } from "zod";

import type { SendOutcome } from "./alert-emails";

/** Sens d'une réponse de Resend (https://resend.com/docs/api-reference/errors). */
export function classifyResponse(status: number, errorName: string): SendOutcome {
  if (status >= 200 && status < 300) {
    return "sent";
  }

  if (status === 409) {
    // Clé déjà utilisée avec un autre contenu : la première tentative était passée.
    return errorName === "invalid_idempotent_request" ? "sent" : "unknown";
  }

  if (status === 400 || status === 422) {
    return "rejected";
  }

  return status >= 500 ? "unknown" : "postponed";
}

const emailSchema = z.email();

/** `adresse@domaine` ou `Nom <adresse@domaine>`. */
export function isValidSender(value: string): boolean {
  const named = /^[^<>\r\n]+<([^<>\r\n]+)>$/.exec(value);
  return emailSchema.safeParse(named ? named[1] : value).success;
}
