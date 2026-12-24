"use server";

import { getCurrentUser } from "@/lib/auth/dal";
import { parsePushEndpoint, parsePushSubscription } from "@/lib/validation/push";
import {
  deletePushDevice,
  hasPushDevice,
  savePushDevice,
  type PushOwner,
} from "@/server/push/store";

export type PushActionResult = "ok" | "inactive" | "signed_out" | "unsupported" | "unavailable";

/** L'identité et la session sont relues à chaque appel. */
async function asOwner(
  run: (owner: PushOwner) => Promise<PushActionResult>,
): Promise<PushActionResult> {
  const user = await getCurrentUser();

  if (!user?.sessionId) {
    return "signed_out";
  }

  try {
    return await run({ userId: user.id, sessionId: user.sessionId });
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
    console.error("[push] action failed", { code });
    return "unavailable";
  }
}

export async function savePushAction(subscription: string): Promise<PushActionResult> {
  const device = parsePushSubscription(subscription);

  if (!device) {
    return "unsupported";
  }

  return asOwner(async (owner) => {
    await savePushDevice(owner, device);
    return "ok";
  });
}

export async function checkPushAction(endpoint: string): Promise<PushActionResult> {
  const parsed = parsePushEndpoint(endpoint);

  if (!parsed) {
    return "inactive";
  }

  return asOwner(async (owner) => ((await hasPushDevice(owner, parsed)) ? "ok" : "inactive"));
}

export async function deletePushAction(endpoint: string): Promise<PushActionResult> {
  const parsed = parsePushEndpoint(endpoint);

  if (!parsed) {
    return "ok";
  }

  return asOwner(async (owner) => {
    await deletePushDevice(owner.userId, parsed);
    return "ok";
  });
}
