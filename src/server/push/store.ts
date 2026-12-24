import "server-only";

import type { PushDevice } from "@/lib/validation/push";
import { getDatabase } from "@/server/db";
import { attempt } from "@/server/db/attempt";
import { callFunction } from "@/server/db/call";
import type { EmailStore } from "@/server/email/run";

import type { PushClaim } from "./message";

/** `service_role` : ces fonctions sont refusées à tous les comptes. */

export type PushOwner = { userId: string; sessionId: string };

function requireDatabase() {
  const database = getDatabase();

  if (!database) {
    throw new Error("database_not_configured");
  }

  return database;
}

export async function savePushDevice(owner: PushOwner, device: PushDevice): Promise<void> {
  await requireDatabase().asService((tx) =>
    callFunction(tx, "save_push_subscription", {
      p_user_id: owner.userId,
      p_session_id: owner.sessionId,
      p_endpoint: device.endpoint,
      p_p256dh: device.keys.p256dh,
      p_auth: device.keys.auth,
    }),
  );
}

export async function hasPushDevice(owner: PushOwner, endpoint: string): Promise<boolean> {
  const [row] = await requireDatabase().asService((tx) =>
    callFunction(tx, "has_push_subscription", {
      p_user_id: owner.userId,
      p_session_id: owner.sessionId,
      p_endpoint: endpoint,
    }),
  );

  return row!.result;
}

export async function deletePushDevice(userId: string, endpoint: string): Promise<void> {
  await requireDatabase().asService((tx) =>
    callFunction(tx, "delete_push_subscription", { p_user_id: userId, p_endpoint: endpoint }),
  );
}

export function createPushStore(): EmailStore<PushClaim> | null {
  const database = getDatabase();

  if (!database) {
    return null;
  }

  const { asService } = database;

  return {
    async claim() {
      const rows = await asService((tx) => callFunction(tx, "claim_push_messages", {}));

      return rows.map((row) => ({
        emailId: row.message_id,
        subscription: { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
        locale: row.locale,
        total: row.total,
        articles: row.articles,
      }));
    },

    async finish(messageId, outcome) {
      // Issue non enregistrée : la reprise remplacera la notification sur l'appareil.
      await attempt("[push] outcome", () =>
        asService((tx) =>
          callFunction(tx, "finish_push_message", { p_message_id: messageId, p_outcome: outcome }),
        ),
      );
    },
  };
}
