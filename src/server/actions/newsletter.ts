"use server";

import { createHmac } from "node:crypto";

import { headers } from "next/headers";
import { after } from "next/server";

import { getClientEnv } from "@/lib/env";
import { getServerEnv } from "@/lib/env.server";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { parseConfirmationToken, parseNewsletterForm } from "@/lib/validation/newsletter";
import { buildConfirmationEmail } from "@/server/email/newsletter-message";
import { createEmailSender } from "@/server/email/resend";
import { confirmSubscription, createSubscriptionRepository } from "@/server/newsletter/store";
import { hashToken, requestSubscription } from "@/server/newsletter/subscription";

export type NewsletterState = "idle" | "ok" | "invalid_email" | "limited" | "unavailable";
export type ConfirmationState = "idle" | "ok" | "unknown_token" | "unavailable";

/** Empreinte de l'adresse IP, pour limiter les demandes sans la conserver. */
async function getVisitorHash(): Promise<string> {
  const requestHeaders = await headers();
  const ip =
    requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    requestHeaders.get("x-real-ip") ||
    "unknown";

  return createHmac("sha256", getServerEnv().SUPABASE_SECRET_KEY ?? "")
    .update(`newsletter:${ip}`)
    .digest("hex");
}

export async function subscribeAction(
  _previousState: NewsletterState,
  formData: FormData,
): Promise<NewsletterState> {
  const input = parseNewsletterForm(formData);

  if (!input) {
    return "invalid_email";
  }

  try {
    const repository = createSubscriptionRepository();
    const sender = createEmailSender();

    if (!repository || !sender) {
      return "unavailable";
    }

    return await requestSubscription(input, {
      repository,
      visitorHash: await getVisitorHash(),
      send: (token) =>
        sender(
          buildConfirmationEmail(
            input.email,
            input.locale,
            token,
            { fr: getDictionary("fr"), en: getDictionary("en") },
            getClientEnv().NEXT_PUBLIC_APP_URL,
          ),
          `newsletter-confirm-${hashToken(token)}`,
        ),
      defer: after,
    });
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
    console.error("[newsletter] request failed", { code });
    return "unavailable";
  }
}

export async function confirmAction(
  _previousState: ConfirmationState,
  formData: FormData,
): Promise<ConfirmationState> {
  const token = parseConfirmationToken(formData.get("token"));

  if (!token) {
    return "unknown_token";
  }

  try {
    return await confirmSubscription(token);
  } catch {
    return "unavailable";
  }
}
