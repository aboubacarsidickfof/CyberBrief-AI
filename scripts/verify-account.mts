import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  PathnameContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";

import { GET as switchLanguage } from "../src/app/api/v1/language/route";
import { LanguageSwitcher } from "../src/components/i18n/language-switcher";
import { accountRoutes, accountPath, authPath, isProtectedPath } from "../src/lib/auth/paths";
import { accountListHref, switchLocaleHref, switchLocalePath } from "../src/lib/content/paths";
import {
  parseCategoriesForm,
  parseDeletionForm,
  parseFollowForm,
  parseProfileForm,
} from "../src/lib/validation/account";
import {
  ALERT_LIMITS,
  parseAlertChange,
  parseAlertForm,
  parseNotificationChange,
} from "../src/lib/validation/alerts";
import { parseBookmarkForm, parseHistoryForm } from "../src/lib/validation/reading-list";
import {
  changeHistory,
  recordReading,
  setBookmark,
  type ReadingListRepository,
} from "../src/server/account/reading-list";
import {
  deleteAccount,
  followCategory,
  saveFollowedCategories,
  type AccountRepository,
  type DeletionRepository,
} from "../src/server/account/settings";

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

// --- Sélecteur de langue -----------------------------------------------------
check(
  "langue : filtres, recherche et page conservés",
  switchLocaleHref("/fr/actualites", "q=faille+zero&category=ransomware&page=2", "en") ===
    "/en/news?q=faille+zero&category=ransomware&page=2" &&
    switchLocaleHref("/en/dashboard/history", "page=3", "fr") ===
      "/fr/tableau-de-bord/historique?page=3" &&
    switchLocaleHref("/fr/actualites/ma-faille", "", "en") === "/en/news/ma-faille",
);
check(
  "langue : jeton de désinscription conservé",
  switchLocaleHref("/fr/desinscription", `token=${ARTICLE}`, "en") ===
    `/en/unsubscribe?token=${ARTICLE}` &&
    switchLocaleHref("/en/unsubscribe", `token=${ARTICLE}`, "fr") ===
      `/fr/desinscription?token=${ARTICLE}`,
);
{
  const next = (href: string) => new URL(href, "http://localhost").searchParams.get("suivant");
  const login = (suivant: string) =>
    switchLocaleHref("/fr/connexion", new URLSearchParams({ suivant }).toString(), "en");
  check(
    "langue : la page demandée avant connexion est traduite, avec ses filtres",
    next(login("/fr/tableau-de-bord/favoris?page=2")) === "/en/dashboard/bookmarks?page=2",
  );
  check(
    "langue : une adresse externe avant connexion est retirée",
    login("https://evil.example/") === "/en/login" && login("//evil.example") === "/en/login",
  );
}
check(
  "langue : aucun paramètre reporté depuis une page inconnue",
  switchLocaleHref("/fr/inconnue", "q=x", "en") === "/en" &&
    switchLocaleHref("/fr", "utm_source=x", "en") === "/en?utm_source=x",
);
{
  const hrefs = (pathname: string, query: string) =>
    [
      ...renderToStaticMarkup(
        createElement(
          PathnameContext.Provider,
          { value: pathname },
          createElement(
            SearchParamsContext.Provider,
            { value: new URLSearchParams(query) },
            createElement(LanguageSwitcher, { currentLocale: "fr", label: "Langue" }),
          ),
        ),
      ).matchAll(/href="([^"]+)"/g),
    ].map((match) => match[1]);
  check(
    "langue : le sélecteur affiché suit la page et ses paramètres",
    hrefs("/fr/actualites", "q=faille").join() === "/fr/actualites?q=faille,/en/news?q=faille" &&
      hrefs("/fr/desinscription", `token=${ARTICLE}`)[1] === `/en/unsubscribe?token=${ARTICLE}`,
  );
}

{
  const redirectFrom = (lang: string, referer?: string) => {
    const response = switchLanguage(
      new Request(`http://localhost/api/v1/language?lang=${lang}`, {
        headers: referer ? { referer } : {},
      }),
    );
    return `${response.status} ${response.headers.get("location")}`;
  };
  check(
    "langue : sans JavaScript, la page d'origine et son jeton sont retrouvés",
    redirectFrom("en", `https://app.example/fr/desinscription?token=${ARTICLE}`) ===
      `307 /en/unsubscribe?token=${ARTICLE}` &&
      redirectFrom("en", "https://app.example/fr/actualites/ma-faille") ===
        "307 /en/news/ma-faille",
  );
  check(
    "langue : origine absente ou étrangère, jamais de sortie du site",
    redirectFrom("en") === "307 /en" &&
      redirectFrom("en", "pas une adresse") === "307 /en" &&
      redirectFrom("en", "https://evil.example//evil.example/fr") === "307 /en" &&
      redirectFrom("//evil.example", "https://app.example/fr/tarifs") === "307 /fr/tarifs",
  );
}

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

// --- Réglages ----------------------------------------------------------------
check(
  "adresses : veille et réglages",
  accountPath("fr", "feed") === "/fr/tableau-de-bord/ma-veille" &&
    accountPath("en", "settings") === "/en/dashboard/settings" &&
    switchLocalePath("/en/dashboard/my-feed", "fr") === "/fr/tableau-de-bord/ma-veille",
);
{
  const parsed = parseProfileForm(form({ displayName: "  Ada  ", locale: "en" }));
  const empty = parseProfileForm(form({ displayName: " ", locale: "fr" }));
  check(
    "profil : nom nettoyé, vide accepté",
    parsed.ok &&
      parsed.profile.display_name === "Ada" &&
      parsed.profile.locale === "en" &&
      empty.ok &&
      empty.profile.display_name === null,
  );
  const short = parseProfileForm(form({ displayName: "A", locale: "fr" }));
  check(
    "profil : nom trop court ou trop long, langue inconnue refusés",
    !short.ok &&
      short.code === "display_name_invalid" &&
      !parseProfileForm(form({ displayName: "a".repeat(81), locale: "fr" })).ok &&
      !parseProfileForm(form({ displayName: "Ada", locale: "de" })).ok,
  );
}

const [CLOUD, NETWORK, RETIRED, UNKNOWN] = [1, 2, 3, 4].map(
  (n) => `cccccccc-0000-4000-8000-00000000000${n}`,
) as [string, string, string, string];

{
  const data = new FormData();
  data.append("categoryIds", CLOUD);
  data.append("categoryIds", CLOUD);
  const invalid = new FormData();
  invalid.append("categoryIds", "cloud");
  check(
    "catégories : doublons retirés, liste vide acceptée, identifiant invalide refusé",
    parseCategoriesForm(data)?.join() === CLOUD &&
      parseCategoriesForm(new FormData())?.length === 0 &&
      parseCategoriesForm(invalid) === null,
  );
  check(
    "suivre : catégorie et état souhaité",
    parseFollowForm(form({ categoryId: CLOUD, followed: "true" }))?.followed === true &&
      parseFollowForm(form({ categoryId: CLOUD })) === null,
  );
}

function fakeAccount(followed: string[] | null, writes = true) {
  const calls: string[] = [];
  const repository: AccountRepository = {
    listActiveCategoryIds: async () => [CLOUD, NETWORK],
    listFollowedCategoryIds: async () => followed,
    follow: async (userId, ids) => {
      calls.push(`follow ${userId} ${ids.join("+")}`);
      return writes;
    },
    unfollow: async (userId, ids) => {
      calls.push(`unfollow ${userId} ${ids.join("+")}`);
      return writes;
    },
  };

  return { repository, calls };
}

{
  const { repository, calls } = fakeAccount([CLOUD, RETIRED]);
  const result = await saveFollowedCategories([NETWORK, UNKNOWN], repository, READER);
  check(
    "catégories : seules les différences sont écrites, la catégorie désactivée est gardée",
    result === "ok" && calls.join() === `follow ${READER} ${NETWORK},unfollow ${READER} ${CLOUD}`,
  );
}
{
  const { repository, calls } = fakeAccount([CLOUD]);
  check(
    "catégories : aucun changement, aucune écriture",
    (await saveFollowedCategories([CLOUD], repository, READER)) === "ok" && calls.length === 0,
  );
}
{
  const { repository, calls } = fakeAccount(null);
  check(
    "catégories : lecture en échec, rien n'est retiré",
    (await saveFollowedCategories([], repository, READER)) === "unavailable" && calls.length === 0,
  );
}
{
  const { repository, calls } = fakeAccount([]);
  const results = [
    await followCategory({ categoryId: CLOUD, followed: true }, repository, READER),
    await followCategory({ categoryId: RETIRED, followed: true }, repository, READER),
    await followCategory({ categoryId: RETIRED, followed: false }, repository, READER),
  ];
  check(
    "suivre : catégorie inactive refusée, mais toujours retirable",
    results.join() === "ok,not_found,ok" &&
      calls.join() === `follow ${READER} ${CLOUD},unfollow ${READER} ${RETIRED}`,
  );
}

// --- Suppression du compte ---------------------------------------------------
check(
  "suppression : mot de passe exigé",
  parseDeletionForm(form({ password: "secret" })) === "secret" &&
    parseDeletionForm(form({ password: "" })) === null &&
    parseDeletionForm(form({ password: "x".repeat(257) })) === null,
);

async function tryDeletion(options: Partial<DeletionRepository> = {}) {
  const calls: string[] = [];
  const traced =
    <T,>(name: string, value: T) =>
    async () => {
      calls.push(name);
      return value;
    };
  const repository: DeletionRepository = {
    getRole: options.getRole ?? traced("role", "free" as const),
    hasValidations: options.hasValidations ?? traced("validations", false),
    checkPassword: options.checkPassword ?? traced("password", "ok" as const),
    cancelBilling: options.cancelBilling ?? traced("billing", true),
    deleteUser: options.deleteUser ?? traced("delete", true),
  };
  const result = await deleteAccount(
    { id: READER, email: "ada@example.test" },
    "secret",
    repository,
  );

  return { result, calls, deleted: calls.includes("delete") };
}

{
  const { result, calls } = await tryDeletion();
  check(
    "suppression : mot de passe vérifié juste avant l'effacement",
    result === "ok" && calls.join() === "role,validations,password,billing,delete",
  );
}
{
  const { result, deleted } = await tryDeletion({ cancelBilling: async () => false });
  check(
    "suppression : refusée tant que l'abonnement n'est pas annulé",
    result === "billing_unavailable" && !deleted,
  );
}
{
  const admin = await tryDeletion({ getRole: async () => "admin" });
  const unknown = await tryDeletion({ getRole: async () => null });
  check(
    "suppression : administrateur ou rôle illisible refusés",
    admin.result === "admin" &&
      unknown.result === "unavailable" &&
      !admin.deleted &&
      !unknown.deleted,
  );
}
{
  const validator = await tryDeletion({ hasValidations: async () => true });
  const unknown = await tryDeletion({ hasValidations: async () => null });
  check(
    "suppression : ancien validateur refusé",
    validator.result === "validator" &&
      unknown.result === "unavailable" &&
      !validator.deleted &&
      !unknown.deleted,
  );
}
{
  const wrong = await tryDeletion({ checkPassword: async () => "invalid" });
  const limited = await tryDeletion({ checkPassword: async () => "rate_limited" });
  check(
    "suppression : mauvais mot de passe ou trop d'essais",
    wrong.result === "invalid_password" &&
      limited.result === "rate_limited" &&
      !wrong.deleted &&
      !limited.deleted,
  );
}
check(
  "suppression : panne signalée",
  (await tryDeletion({ deleteUser: async () => false })).result === "unavailable",
);

// --- Alertes -----------------------------------------------------------------
check(
  "adresses : alertes et notifications",
  accountPath("fr", "alerts") === "/fr/tableau-de-bord/alertes" &&
    switchLocalePath("/en/dashboard/alerts", "fr") === "/fr/tableau-de-bord/alertes" &&
    accountListHref("en", "notifications", 2) === "/en/dashboard/notifications?page=2",
);
{
  const data = form({ name: " Cloud ", keywords: "Azure,  zero   day ; azure\nCVE-2026-1" });
  data.append("categoryIds", CLOUD);
  data.append("categoryIds", CLOUD);
  data.set("minCriticality", "high");
  const parsed = parseAlertForm(data);
  check(
    "alerte : saisie nettoyée",
    parsed.ok &&
      parsed.alert.id === null &&
      parsed.alert.values.name === "Cloud" &&
      parsed.alert.values.keywords.join("|") === "Azure|zero day|CVE-2026-1" &&
      parsed.alert.values.category_ids.join() === CLOUD &&
      parsed.alert.values.min_criticality === "high",
  );
}
{
  const code = (values: Record<string, string>) => {
    const parsed = parseAlertForm(form({ name: "Veille", ...values }));
    return parsed.ok ? "ok" : parsed.code;
  };
  check("alerte : un critère au moins", code({}) === "criteria_required");
  check("alerte : la criticité seule suffit", code({ minCriticality: "critical" }) === "ok");
  check(
    "alerte : nom exigé et borné",
    code({ name: " ", keywords: "azure" }) === "name_invalid" &&
      code({ name: "a".repeat(121), keywords: "azure" }) === "name_invalid",
  );
  check(
    "alerte : mots-clés trop courts, trop longs ou trop nombreux refusés",
    code({ keywords: "C++" }) === "keywords_invalid" &&
      code({ keywords: "a".repeat(51) }) === "keywords_invalid" &&
      code({ keywords: Array.from({ length: 11 }, (_, i) => `mot${i}`).join() }) ===
        "keywords_invalid",
  );
  check(
    "alerte : catégorie, criticité ou identifiant invalides refusés",
    code({ categoryIds: "cloud" }) === "invalid" &&
      code({ minCriticality: "urgent" }) === "invalid" &&
      code({ keywords: "azure", alertId: "1" }) === "invalid",
  );
}
check(
  "alerte : pause, reprise et suppression",
  parseAlertChange(form({ alertId: CLOUD, intent: "pause" }))?.intent === "pause" &&
    parseAlertChange(form({ alertId: CLOUD, intent: "delete" }))?.intent === "delete" &&
    parseAlertChange(form({ alertId: CLOUD, intent: "autre" })) === null &&
    parseAlertChange(form({ intent: "delete" })) === null,
);
check(
  "notifications : une ou toutes, jamais de suppression sans identifiant",
  parseNotificationChange(form({ intent: "read", notificationId: CLOUD }))?.intent === "read" &&
    parseNotificationChange(form({ intent: "read_all" }))?.intent === "read_all" &&
    parseNotificationChange(form({ intent: "remove" })) === null,
);
check("alertes : 3 gratuites, 20 sinon", ALERT_LIMITS.free === 3 && ALERT_LIMITS.pro === 20);

console.log(`${passed}/${passed + failed} contrôles réussis (espace personnel, mocks uniquement)`);

if (failed > 0) {
  process.exitCode = 1;
}
