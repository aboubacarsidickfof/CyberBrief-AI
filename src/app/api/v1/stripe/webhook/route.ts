import { connection } from "next/server";
import type Stripe from "stripe";

import {
  apiJson,
  apiPayloadTooLarge,
  apiServiceUnavailable,
  apiUnauthorized,
} from "@/lib/api/response";
import { readLimitedBody } from "@/lib/automation/webhook";
import { syncCustomer } from "@/server/billing/billing";
import { eventCustomerId } from "@/server/billing/events";
import { createBillingGateway, getBillingConfig } from "@/server/billing/stripe";
import { createBillingStore } from "@/server/billing/store";

const MAX_BODY_BYTES = 512 * 1024;

/**
 * POST /api/v1/stripe/webhook
 *
 * Le message signé dit seulement quel client relire : l'état vient toujours de
 * l'API Stripe. Toute réponse autre que 2xx provoque un nouvel envoi.
 */
export async function POST(request: Request) {
  await connection();

  const config = getBillingConfig();
  const store = createBillingStore();

  if (!config || !store) {
    return apiServiceUnavailable();
  }

  const body = await readLimitedBody(request, MAX_BODY_BYTES);

  if (!body.ok) {
    return body.reason === "too_large" ? apiPayloadTooLarge() : apiUnauthorized();
  }

  let event: Stripe.Event;

  try {
    event = config.stripe.webhooks.constructEvent(
      body.body,
      request.headers.get("stripe-signature") ?? "",
      config.webhookSecret,
    );
  } catch {
    return apiUnauthorized();
  }

  const customerId = eventCustomerId(event);
  const result = customerId
    ? await syncCustomer(customerId, {
        gateway: createBillingGateway(config.stripe),
        store,
        productId: config.productId,
      })
    : "ignored";

  return result === "unavailable" ? apiServiceUnavailable() : apiJson({ data: { result } });
}
