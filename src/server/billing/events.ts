import type Stripe from "stripe";

/** Client concerné par un message Stripe, ou `null` si le message ne nous intéresse pas. */
export function eventCustomerId(event: Pick<Stripe.Event, "type" | "data">): string | null {
  if (
    event.type !== "checkout.session.completed" &&
    !event.type.startsWith("customer.subscription.")
  ) {
    return null;
  }

  const { customer } = event.data.object as { customer?: string | { id: string } | null };

  return typeof customer === "string" ? customer : (customer?.id ?? null);
}
