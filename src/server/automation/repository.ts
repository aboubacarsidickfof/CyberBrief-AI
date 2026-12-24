import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";

import {
  resolveProcessingStartedAt,
  type AutomationIngestItem,
  type AutomationIngestRepository,
  type AutomationSource,
  type IngestItemPatch,
  type NewIngestItemRow,
  type SourceLookupResult,
} from "./ingest";
import type { AutomationLogRepository, NewAutomationLogRow } from "./logs";

/**
 * Dépôt Supabase de l'automatisation (`service_role`, `server-only`).
 *
 * Les tables `ingest_items` et `automation_logs` ne sont pas modifiables par
 * un client (`anon` ou `authenticated`, même admin) : seules les fonctions
 * serveur de confiance / le webhook signé écrivent.
 */

export type SupabaseAutomationRepository = AutomationIngestRepository & AutomationLogRepository;

export function createSupabaseAutomationRepository(): SupabaseAutomationRepository | null {
  const supabase = createSupabaseAdminClient();

  if (!supabase) {
    return null;
  }

  return {
    async findSourceBySlug(slug: string): Promise<SourceLookupResult> {
      const { data, error } = await supabase
        .from("sources")
        .select("id, slug, name, is_active")
        .eq("slug", slug)
        .maybeSingle();

      if (error) {
        return { status: "error" };
      }

      if (!data) {
        return { status: "not_found" };
      }

      const source: AutomationSource = {
        id: data.id,
        slug: data.slug,
        name: data.name,
        isActive: data.is_active,
      };

      return { status: "ok", source };
    },

    async findIngestItemByUrlHash(urlHash: string) {
      const { data, error } = await supabase
        .from("ingest_items")
        .select("id, status, article_id, attempts, raw_payload, received_at")
        .eq("url_hash", urlHash)
        .maybeSingle();

      if (error) {
        return { status: "error" } as const;
      }

      if (!data) {
        return { status: "not_found" } as const;
      }

      const item: AutomationIngestItem = {
        id: data.id,
        status: data.status,
        articleId: data.article_id,
        attempts: data.attempts,
        processingStartedAt: resolveProcessingStartedAt(data.raw_payload, data.received_at),
      };

      return { status: "ok", item } as const;
    },

    async insertIngestItem(row: NewIngestItemRow) {
      const { data, error } = await supabase.from("ingest_items").insert(row).select("id").single();

      if (error) {
        if (error.code === "23505") {
          return { status: "duplicate" } as const;
        }

        return { status: "error" } as const;
      }

      if (!data) {
        return { status: "error" } as const;
      }

      return { status: "created", id: data.id } as const;
    },

    async claimIngestItem(expected, patch) {
      const { data, error } = await supabase
        .from("ingest_items")
        .update(patch)
        .eq("id", expected.id)
        .eq("status", expected.status)
        .eq("attempts", expected.attempts)
        .select("id")
        .maybeSingle();

      if (error) {
        return "error";
      }

      return data ? "claimed" : "lost";
    },

    async updateIngestItem(id: string, patch: IngestItemPatch): Promise<boolean> {
      const { data, error } = await supabase
        .from("ingest_items")
        .update(patch)
        .eq("id", id)
        .select("id")
        .maybeSingle();

      return !error && Boolean(data);
    },

    async recordExists(
      table: "ingest_items" | "articles",
      id: string,
    ): Promise<{ status: "ok"; exists: boolean } | { status: "error" }> {
      const { data, error } = await supabase.from(table).select("id").eq("id", id).maybeSingle();

      if (error) {
        return { status: "error" };
      }

      return { status: "ok", exists: Boolean(data) };
    },

    async insertAutomationLog(row: NewAutomationLogRow) {
      const { data, error } = await supabase
        .from("automation_logs")
        .insert(row)
        .select("id")
        .single();

      if (error || !data) {
        return { status: "error" } as const;
      }

      return { status: "created", id: Number(data.id) } as const;
    },
  };
}
