import { z } from "zod";

/** Saisie des favoris et de l'historique. L'identité du lecteur n'en fait jamais partie. */

const articleIdSchema = z.uuid();

const bookmarkSchema = z.object({
  articleId: articleIdSchema,
  saved: z.enum(["true", "false"]).transform((value) => value === "true"),
});

const historySchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("remove"), articleId: articleIdSchema }),
  z.object({ intent: z.literal("clear") }),
]);

export type BookmarkRequest = z.infer<typeof bookmarkSchema>;
export type HistoryRequest = z.infer<typeof historySchema>;

export function isArticleId(value: unknown): value is string {
  return articleIdSchema.safeParse(value).success;
}

export function parseBookmarkForm(formData: FormData): BookmarkRequest | null {
  return bookmarkSchema.safeParse(Object.fromEntries(formData)).data ?? null;
}

export function parseHistoryForm(formData: FormData): HistoryRequest | null {
  return historySchema.safeParse(Object.fromEntries(formData)).data ?? null;
}
