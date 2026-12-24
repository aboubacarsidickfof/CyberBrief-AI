import {
  isArticleId,
  type BookmarkRequest,
  type HistoryRequest,
} from "@/lib/validation/reading-list";

/**
 * Favoris et historique de lecture : règles, sans accès réseau.
 * Chaque écriture porte l'identifiant du lecteur, issu de sa session.
 */

export type ReadingListResult = "ok" | "not_found" | "unavailable";

export type ReadingListRepository = {
  /** Article publié et visible par le lecteur ; `null` si la lecture échoue. */
  canRead: (articleId: string) => Promise<boolean | null>;
  /** Les écritures renvoient `false` en cas d'échec. */
  addBookmark: (userId: string, articleId: string) => Promise<boolean>;
  removeBookmark: (userId: string, articleId: string) => Promise<boolean>;
  saveReading: (userId: string, articleId: string, readAt: string) => Promise<boolean>;
  removeReading: (userId: string, articleId: string) => Promise<boolean>;
  clearHistory: (userId: string) => Promise<boolean>;
};

const toResult = (written: boolean): ReadingListResult => (written ? "ok" : "unavailable");

async function whenReadable(
  articleId: string,
  repository: ReadingListRepository,
  write: () => Promise<boolean>,
): Promise<ReadingListResult> {
  const readable = await repository.canRead(articleId);

  if (readable === null) {
    return "unavailable";
  }

  return readable ? toResult(await write()) : "not_found";
}

export async function setBookmark(
  { articleId, saved }: BookmarkRequest,
  repository: ReadingListRepository,
  userId: string,
): Promise<ReadingListResult> {
  // Un article devenu invisible doit rester retirable.
  return saved
    ? whenReadable(articleId, repository, () => repository.addBookmark(userId, articleId))
    : toResult(await repository.removeBookmark(userId, articleId));
}

export async function recordReading(
  articleId: unknown,
  repository: ReadingListRepository,
  userId: string,
  now: Date,
): Promise<ReadingListResult> {
  if (!isArticleId(articleId)) {
    return "not_found";
  }

  return whenReadable(articleId, repository, () =>
    repository.saveReading(userId, articleId, now.toISOString()),
  );
}

export async function changeHistory(
  request: HistoryRequest,
  repository: ReadingListRepository,
  userId: string,
): Promise<ReadingListResult> {
  return toResult(
    request.intent === "clear"
      ? await repository.clearHistory(userId)
      : await repository.removeReading(userId, request.articleId),
  );
}
