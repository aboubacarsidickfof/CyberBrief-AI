"use server";

import { parseUnsubscribeToken } from "@/lib/validation/emails";
import { unsubscribe } from "@/server/email/store";

export type UnsubscribeState = "idle" | "ok" | "unknown_token" | "unavailable";

/** Sans session : le jeton du lien identifie le compte et ne permet que cela. */
export async function unsubscribeAction(
  _previousState: UnsubscribeState,
  formData: FormData,
): Promise<UnsubscribeState> {
  const token = parseUnsubscribeToken(formData.get("token"));

  if (!token) {
    return "unknown_token";
  }

  try {
    return await unsubscribe(token);
  } catch {
    return "unavailable";
  }
}
