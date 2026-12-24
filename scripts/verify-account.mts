import { accountRoutes, accountPath, authPath, isProtectedPath } from "../src/lib/auth/paths";
import { accountListHref, switchLocalePath } from "../src/lib/content/paths";
import { parseBookmarkForm, parseHistoryForm } from "../src/lib/validation/reading-list";
import {
  changeHistory,
  recordReading,
  setBookmark,
  type ReadingListRepository,
} from "../src/server/account/reading-list";

/**
 * Vérification de l'espace personnel (Phase 8) sans réseau ni écriture en base.
 *
 * Exécution : npm run verify:account
 */

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean): void {
  if (condition) {
    passed += 1;
    return;
  }

  failed += 1;
  console.error(`✗ ${name}`);
}

const ARTICLE = "aaaaaaaa-0000-4000-8000-000000000001";
const READER = "11111111-0000-4000-8000-000000000001";

function form(values: Record<string, string>): FormData {
  const data = new FormData();

  for (const [key, value] of Object.entries(values)) {
    data.set(key, value);
  }

  return data;
}

function fakeRepository(options: { readable?: boolean | null; writes?: boolean } = {}) {
  const calls: string[] = [];
  const write = (name: string) => async (userId: string, articleId?: string, at?: string) => {
    calls.push([name, userId, articleId, at].filter(Boolean).join(" "));
    return options.writes ?? true;
  };
  const repository: ReadingListRepository = {
    canRead: async () => (options.readable === undefined ? true : options.readable),
    addBookmark: write("add"),
    removeBookmark: write("remove"),
    saveReading: write("read"),
    removeReading: write("forget"),
    clearHistory: write("clear"),
  };

  return { repository, calls };
}

// --- Adresses ----------------------------------------------------------------
check(
  "adresses : favoris et historique dans les deux langues",
  accountPath("fr", "bookmarks") === "/fr/tableau-de-bord/favoris" &&
    accountPath("en", "bookmarks") === "/en/dashboard/bookmarks" &&
    accountPath("fr", "history") === "/fr/tableau-de-bord/historique" &&
    accountPath("en", "history") === "/en/dashboard/history",
);
check(
  "adresses : toutes protégées",
  (["fr", "en"] as const).every((locale) =>
    (Object.keys(accountRoutes) as (keyof typeof accountRoutes)[]).every((key) =>
      isProtectedPath(accountPath(locale, key)),
    ),
  ),
);
check(
  "adresses : le changement de langue garde la page",
  switchLocalePath("/fr/tableau-de-bord/favoris", "en") === "/en/dashboard/bookmarks" &&
    switchLocalePath("/en/dashboard/history", "fr") === "/fr/tableau-de-bord/historique" &&
    switchLocalePath("/fr/tableau-de-bord", "en") === authPath("en", "dashboard") &&
    switchLocalePath("/fr/tableau-de-bord/inconnu", "en") === authPath("en", "dashboard"),
);
check(
  "adresses : la page 1 est omise",
  accountListHref("fr", "history", 1) === "/fr/tableau-de-bord/historique" &&
    accountListHref("en", "bookmarks", 3) === "/en/dashboard/bookmarks?page=3",
);

// --- Saisie ------------------------------------------------------------------
check(
  "favori : article et état souhaité",
  JSON.stringify(parseBookmarkForm(form({ articleId: ARTICLE, saved: "true" }))) ===
    JSON.stringify({ articleId: ARTICLE, saved: true }) &&
    parseBookmarkForm(form({ articleId: ARTICLE, saved: "false" }))?.saved === false,
);
check(
  "favori : identifiant ou état invalide refusé",
  parseBookmarkForm(form({ articleId: "1 or 1=1", saved: "true" })) === null &&
    parseBookmarkForm(form({ articleId: ARTICLE })) === null &&
    parseBookmarkForm(form({ articleId: ARTICLE, saved: "oui" })) === null,
);
check(
  "historique : retrait d'une ligne ou effacement complet",
  parseHistoryForm(form({ intent: "remove", articleId: ARTICLE }))?.intent === "remove" &&
    parseHistoryForm(form({ intent: "clear" }))?.intent === "clear",
);
check(
  "historique : un retrait sans article n'efface jamais tout",
  parseHistoryForm(form({ intent: "remove" })) === null &&
    parseHistoryForm(form({ articleId: ARTICLE })) === null &&
    parseHistoryForm(form({ intent: "all" })) === null,
);

// --- Favoris -----------------------------------------------------------------
{
  const { repository, calls } = fakeRepository();
  const added = await setBookmark({ articleId: ARTICLE, saved: true }, repository, READER);
  const removed = await setBookmark({ articleId: ARTICLE, saved: false }, repository, READER);
  check(
    "favori : ajouté puis retiré pour le lecteur courant",
    added === "ok" &&
      removed === "ok" &&
      calls.join() === `add ${READER} ${ARTICLE},remove ${READER} ${ARTICLE}`,
  );
}
{
  const { repository, calls } = fakeRepository({ readable: false });
  const added = await setBookmark({ articleId: ARTICLE, saved: true }, repository, READER);
  check("favori : article invisible refusé", added === "not_found" && calls.length === 0);
  check(
    "favori : un article devenu invisible reste retirable",
    (await setBookmark({ articleId: ARTICLE, saved: false }, repository, READER)) === "ok",
  );
}
check(
  "favori : panne de lecture ou d'écriture signalée",
  (await setBookmark(
    { articleId: ARTICLE, saved: true },
    fakeRepository({ readable: null }).repository,
    READER,
  )) === "unavailable" &&
    (await setBookmark(
      { articleId: ARTICLE, saved: true },
      fakeRepository({ writes: false }).repository,
      READER,
    )) === "unavailable",
);

// --- Historique --------------------------------------------------------------
{
  const { repository, calls } = fakeRepository();
  const now = new Date("2026-12-24T10:00:00.000Z");
  const result = await recordReading(ARTICLE, repository, READER, now);
  check(
    "lecture : enregistrée avec sa date",
    result === "ok" && calls.join() === `read ${READER} ${ARTICLE} 2026-12-24T10:00:00.000Z`,
  );
}
{
  const { repository, calls } = fakeRepository({ readable: false });
  const now = new Date();
  check(
    "lecture : article invisible ou identifiant invalide ignoré",
    (await recordReading(ARTICLE, repository, READER, now)) === "not_found" &&
      (await recordReading("x", repository, READER, now)) === "not_found" &&
      calls.length === 0,
  );
}
{
  const { repository, calls } = fakeRepository();
  await changeHistory({ intent: "remove", articleId: ARTICLE }, repository, READER);
  await changeHistory({ intent: "clear" }, repository, READER);
  check(
    "historique : retrait et effacement limités au lecteur",
    calls.join() === `forget ${READER} ${ARTICLE},clear ${READER}`,
  );
  check(
    "historique : panne signalée",
    (await changeHistory(
      { intent: "clear" },
      fakeRepository({ writes: false }).repository,
      READER,
    )) === "unavailable",
  );
}

console.log(`${passed}/${passed + failed} contrôles réussis (espace personnel, mocks uniquement)`);

if (failed > 0) {
  process.exitCode = 1;
}
