import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { PushDevice } from "@/lib/validation/push";
import type { EmailStore } from "@/server/email/run";

import type { PushClaim } from "./message";

/** `service_role` : ces fonctions sont refusées à tous les comptes. */

export type PushOwner = { userId: string; sessionId: string };

function requireTrustedClient() {
  const trusted = createSupabaseAdminClient();

  if (!trusted) {
    throw new Error("supabase_not_configured");
  }

  return trusted;
}

export async function savePushDevice(owner: PushOwner, device: PushDevice): Promise<void> {
  const { error } = await requireTrustedClient().rpc("save_push_subscription", {
    p_user_id: owner.userId,
    p_session_id: owner.sessionId,
    p_endpoint: device.endpoint,
    p_p256dh: device.keys.p256dh,
    p_auth: device.keys.auth,
  });

  if (error) {
    throw error;
  }
}

export async function hasPushDevice(owner: PushOwner, endpoint: string): Promise<boolean> {
  const { data, error } = await requireTrustedClient().rpc("has_push_subscription", {
    p_user_id: owner.userId,
    p_session_id: owner.sessionId,
    p_endpoint: endpoint,
  });

  if (error) {
    throw error;
  }

  return data;
}

export async function deletePushDevice(userId: string, endpoint: string): Promise<void> {
  const { error } = await requireTrustedClient().rpc("delete_push_subscription", {
    p_user_id: userId,
    p_endpoint: endpoint,
  });

  if (error) {
    throw error;
  }
}

export function createPushStore(): EmailStore<PushClaim> | null {
  const trusted = createSupabaseAdminClient();

  if (!trusted) {
    return null;
  }

  return {
    async claim() {
      const { data, error } = await trusted.rpc("claim_push_messages", {});

      if (error) {
        throw error;
      }

      return data.map((row) => ({
        emailId: row.message_id,
        subscription: { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
        locale: row.locale,
        total: Number(row.total),
        articles: row.articles,
      }));
    },

    async finish(messageId, outcome) {
      const { error } = await trusted.rpc("finish_push_message", {
        p_message_id: messageId,
        p_outcome: outcome,
      });

      // Issue non enregistrée : la reprise remplacera la notification sur l'appareil.
      if (error) {
        console.error("[push] outcome not saved", { code: error.code });
      }
    },
  };
}
