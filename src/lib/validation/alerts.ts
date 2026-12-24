import { z } from "zod";

import type { CriticalityLevel, UserRole } from "@/types/database";

import { criticalityLevels } from "./content";

/** Saisie des alertes et des notifications. L'identité vient toujours de la session. */

/** Alertes par compte, en pause comprises. La base applique la même limite. */
export const ALERT_LIMITS: Record<UserRole, number> = {
  visitor: 3,
  free: 3,
  pro: 20,
  business: 20,
  admin: 20,
};

export const ALERT_NAME_MAX_LENGTH = 120;
export const ALERT_MAX_KEYWORDS = 10;
const KEYWORD_MAX_LENGTH = 50;
const MAX_CATEGORIES = 50;

export type AlertValues = {
  name: string;
  keywords: string[];
  category_ids: string[];
  min_criticality: CriticalityLevel | null;
};

/** `id` nul : création. */
export type AlertRequest = { id: string | null; values: AlertValues };
export type AlertInputError = "name_invalid" | "keywords_invalid" | "criteria_required" | "invalid";

const nameSchema = z.string().trim().min(1).max(ALERT_NAME_MAX_LENGTH);
const alertSchema = z.object({
  id: z.uuid().nullable(),
  categoryIds: z.array(z.uuid()).max(MAX_CATEGORIES),
  minCriticality: z.enum(criticalityLevels).nullable(),
});

/** Texte comparé par la base : sans accents, majuscules ni ponctuation. */
function comparable(keyword: string): string {
  return keyword
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function parseKeywords(value: FormDataEntryValue | null): string[] | null {
  const unique = new Map<string, string>();

  for (const entry of String(value ?? "").split(/[,;\n]/)) {
    const keyword = entry.trim().replace(/\s+/g, " ");
    const key = comparable(keyword);

    if (!keyword) {
      continue;
    }

    if (key.length < 2 || keyword.length > KEYWORD_MAX_LENGTH) {
      return null;
    }

    if (!unique.has(key)) {
      unique.set(key, keyword);
    }
  }

  return unique.size <= ALERT_MAX_KEYWORDS ? [...unique.values()] : null;
}

export function parseAlertForm(
  formData: FormData,
): { ok: true; alert: AlertRequest } | { ok: false; code: AlertInputError } {
  const name = nameSchema.safeParse(formData.get("name"));

  if (!name.success) {
    return { ok: false, code: "name_invalid" };
  }

  const keywords = parseKeywords(formData.get("keywords"));

  if (!keywords) {
    return { ok: false, code: "keywords_invalid" };
  }

  const { data } = alertSchema.safeParse({
    id: formData.get("alertId") || null,
    categoryIds: [...new Set(formData.getAll("categoryIds"))],
    minCriticality: formData.get("minCriticality") || null,
  });

  if (!data) {
    return { ok: false, code: "invalid" };
  }

  if (keywords.length === 0 && data.categoryIds.length === 0 && !data.minCriticality) {
    return { ok: false, code: "criteria_required" };
  }

  return {
    ok: true,
    alert: {
      id: data.id,
      values: {
        name: name.data,
        keywords,
        category_ids: data.categoryIds,
        min_criticality: data.minCriticality,
      },
    },
  };
}

const alertChangeSchema = z.object({
  alertId: z.uuid(),
  intent: z.enum(["pause", "resume", "delete"]),
});

const notificationChangeSchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("read"), notificationId: z.uuid() }),
  z.object({ intent: z.literal("remove"), notificationId: z.uuid() }),
  z.object({ intent: z.literal("read_all") }),
]);

export type AlertChange = z.infer<typeof alertChangeSchema>;
export type NotificationChange = z.infer<typeof notificationChangeSchema>;

export function parseAlertChange(formData: FormData): AlertChange | null {
  return alertChangeSchema.safeParse(Object.fromEntries(formData)).data ?? null;
}

export function parseNotificationChange(formData: FormData): NotificationChange | null {
  return notificationChangeSchema.safeParse(Object.fromEntries(formData)).data ?? null;
}
