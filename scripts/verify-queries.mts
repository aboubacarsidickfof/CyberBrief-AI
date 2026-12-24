import { readFileSync } from "node:fs";

import { visitAs } from "./support/page-context.mjs";
import { withTemporaryDatabase } from "./support/temporary-database.mjs";

/**
 * Lectures et écritures du site sur une vraie base PostgreSQL jetable : ce que
 * voient un visiteur, un lecteur, un abonné et un administrateur, et ce que
 * chacun peut modifier.
 *
 * Exécution : TEST_DATABASE_URL=postgresql://… npm run verify:queries
 */

let passed = 0;
let failed = 0;

function check(name: string, condition: unknown): void {
  if (condition === true) {
    passed += 1;
  } else {
    failed += 1;
    console.error(`✗ ${name}`);
  }
}

const ADMIN = "aaaaaaaa-0000-4000-8000-000000000001";
const READER = "aaaaaaaa-0000-4000-8000-000000000002";
const PRO = "aaaaaaaa-0000-4000-8000-000000000004";
const SOURCE = "cccccccc-0000-4000-8000-000000000001";
const NOBODY = "dddddddd-0000-4000-8000-000000000009";
const article = (n: number) => `bbbbbbbb-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** Les erreurs attendues sont notées par le site : elles ne doivent pas brouiller le résultat. */
async function quietly<T>(work: () => Promise<T>): Promise<T> {
  const original = console.error;
  console.error = () => {};
  try {
    return await work();
  } finally {
    console.error = original;
  }
}

await withTemporaryDatabase(async ({ url, owner }) => {
  process.env.DATABASE_URL = url;
  process.env.OPENAI_MONTHLY_BUDGET_USD = "10";

  const query = async <T = Record<string, unknown>,>(text: string, values: unknown[] = []) =>
    (await owner.query(text, values)).rows as T[];
  const one = async <T,>(text: string, values: unknown[] = []) =>
    Object.values((await query<Record<string, T>>(text, values))[0] ?? {})[0] as T;

  await owner.query(readFileSync("tests/postgres/support/donnees.sql", "utf8"));
  await owner.query(`
    update public.articles set
      reference_links = '[{"label":"Avis","url":"https://vendor.example/avis"}]',
      glossary = '[{"term":"RCE","definition":"Exécution à distance"}]',
      confirmed_facts = '{"Un fait"}'
    where slug = 'article-test-1';
    insert into public.article_categories (article_id, category_id)
      select a.id, c.id from public.articles a join public.categories c
        on (a.slug, c.slug) in (('article-test-1','cloud'), ('article-test-1','ai'),
          ('article-test-2','cloud'), ('article-test-3','cloud'), ('article-test-4','quantique'),
          ('article-test-13','cloud'));
    insert into public.article_translations
      (article_id, locale, title, summary, deep_analysis, status, validated_by, validated_at)
    values
      ('${article(1)}', 'en', 'Zebra advisory', 'Test summary with 100% coverage', 'SECRET EN',
        'published', '${ADMIN}', now()),
      ('${article(2)}', 'en', 'Giraffe draft', null, null, 'draft', null, null);
    insert into public.vulnerabilities (cve_id, title, description, cvss_score, cvss_vector, severity,
      exploited_in_wild, affected_products, affected_versions, patches, published_at) values
      ('CVE-2026-0001', 'Un', 'Première faille', 9.8, 'CVSS:3.1/AV:N/AC:L', 'critical', true,
        '["Passerelle Alpha"]', '{"1.0"}', '[{"label":"Correctif","url":"https://vendor.example/p"}]', now()),
      ('CVE-2026-0002', null, 'Deuxième faille', 5, null, 'medium', false, '["Client Beta"]', '{}', '[]',
        now() - interval '1 day'),
      ('CVE-2026-0003', null, 'Sans date', null, null, null, false, '[]', '{}', '[]', null);`);

  const { getServerEnv } = await import("../src/lib/env.server");
  const { getDatabase } = await import("../src/server/db");
  const news = await import("../src/server/queries/news");
  const { getCategoryList, getCategoryBySlug } = await import("../src/server/queries/categories");
  const vulnerabilities = await import("../src/server/queries/vulnerabilities");
  const { getSitemapContent } = await import("../src/server/queries/sitemap");

  // --- Articles publics ------------------------------------------------------------
  const list = async (options: Partial<Parameters<typeof news.getArticleList>[0]> = {}) => {
    const result = await news.getArticleList({ locale: "fr", page: 1, limit: 10, ...options });
    if (result.status !== "ok") throw new Error("liste indisponible");
    return result;
  };
  const total = async (options: Parameters<typeof list>[0]) => (await list(options)).total;

  visitAs(null);
  const first = await list();
  const pages = [first, await list({ page: 2 }), await list({ page: 3 })];
  const slugs = pages.flatMap((page) => page.articles.map(({ slug }) => slug));
  check(
    "visiteur : 21 articles publiés et gratuits, chacun une seule fois",
    first.total === 21 &&
      first.totalPages === 3 &&
      new Set(slugs).size === 21 &&
      !slugs.includes("article-test-7") &&
      !slugs.includes("article-test-13"),
  );
  const beyond = await list({ page: 40 });
  check(
    "page au-delà de la dernière : vide, avec le vrai total",
    beyond.articles.length === 0 && beyond.total === 21,
  );
  visitAs(PRO);
  check("abonné : l'article réservé en plus", (await total({})) === 22);
  visitAs(ADMIN);
  check("administrateur : aucun brouillon dans les pages publiques", (await total({})) === 22);

  visitAs(null);
  const cloud = await list({ category: "cloud" });
  check("catégorie : ses seuls articles publiés", cloud.total === 3);
  check(
    "catégorie : l'article garde toutes ses catégories, traduites",
    cloud.articles.find(({ slug }) => slug === "article-test-1")?.categories.length === 2 &&
      cloud.articles[0]?.categories.some(({ name }) => name === "Sécurité cloud"),
  );
  const categoryIds = (
    await query<{ id: string }>("select id from public.categories where slug in ('cloud', 'ai')")
  ).map(({ id }) => id);
  check(
    "plusieurs catégories : un article commun n'est compté qu'une fois",
    (await total({ categoryIds })) === 3,
  );
  check("aucune catégorie suivie : aucun article", (await total({ categoryIds: [] })) === 0);
  check(
    "criticité et dates : combinées",
    (await total({ criticality: "critical" })) ===
      (await one<number>(
        "select count(*)::int from public.articles where criticality='critical' and status='published' and not is_premium",
      )) &&
      (await total({ from: new Date().toISOString() })) === 0 &&
      (await total({ to: new Date().toISOString() })) === 21,
  );
  await owner.query(
    "update public.articles set published_at = now() - interval '9 days' where slug = 'article-test-20'",
  );
  check(
    "tri : du plus ancien au plus récent",
    (await list({ sort: "oldest" })).articles[0]?.slug === "article-test-20" &&
      (await list({ page: 3 })).articles.at(-1)?.slug === "article-test-20",
  );

  // --- Recherche -------------------------------------------------------------------
  const search = async (q: string, locale: "fr" | "en" = "fr") =>
    (await list({ q, locale, limit: 50 })).articles.map(({ slug }) => slug);
  check("recherche : dans le texte de l'article", (await search("article test")).length === 21);
  check(
    "recherche : traduction publiée, dans sa langue seulement",
    (await search("zebra", "en")).join() === "article-test-1" &&
      (await search("zebra")).length === 0,
  );
  check(
    "recherche : jamais une traduction en brouillon",
    (await search("giraffe", "en")).length === 0,
  );
  check(
    "recherche : % et _ sont des caractères ordinaires",
    (await search("100%", "en")).join() === "article-test-1" &&
      (await search("0_0", "en")).length === 0,
  );
  check(
    "recherche : filtres et texte d'attaque",
    (await total({ q: "zebra", locale: "en", category: "network" })) === 0 &&
      (await search("'); drop table articles; --")).length === 0,
  );

  // --- Fiche -----------------------------------------------------------------------
  const detail = async (slug: string, locale: "fr" | "en" = "fr", includeDeepAnalysis = false) => {
    const result = await news.getArticleBySlug({ slug, locale, includeDeepAnalysis });
    return result.status === "ok" ? result.article : null;
  };
  const french = await detail("article-test-1");
  check(
    "fiche : listes, liens et glossaire",
    french?.confirmedFacts.join() === "Un fait" &&
      french.references[0]?.url === "https://vendor.example/avis" &&
      french.glossary[0]?.term === "RCE" &&
      french.availableLocales.join() === "fr,en",
  );
  check(
    "analyse réservée : signalée, jamais transmise",
    french?.deepAnalysisLocked === true && !JSON.stringify(french).includes("SECRET"),
  );
  const english = await detail("article-test-1", "en", true);
  check(
    "fiche anglaise : traduction, et son analyse pour un abonné",
    english?.title === "Zebra advisory" &&
      english.deepAnalysis === "SECRET EN" &&
      !english.isFallback,
  );
  const fallback = await detail("article-test-2", "en", true);
  check(
    "fiche sans traduction publiée : texte français signalé",
    fallback?.title === "Article de test 2" &&
      fallback.isFallback &&
      fallback.deepAnalysis === "SECRETPREMIUM",
  );
  check(
    "fiche : brouillon et article réservé introuvables",
    (await detail("article-test-13")) === null && (await detail("article-test-7")) === null,
  );
  visitAs(ADMIN);
  check(
    "fiche : brouillon introuvable même pour l'administrateur",
    (await detail("article-test-13")) === null,
  );
  visitAs(null);
  const related = await news.getRelatedArticles({
    locale: "fr",
    categorySlug: "cloud",
    excludeId: article(1),
  });
  check(
    "articles liés : même catégorie, sans l'article lu",
    related.status === "ok" &&
      related.articles
        .map(({ slug }) => slug)
        .sort()
        .join() === "article-test-2,article-test-3",
  );

  // --- Catégories, vulnérabilités, plan du site --------------------------------------
  visitAs(ADMIN);
  const categories = await getCategoryList("en");
  check(
    "catégories : actives, dans l'ordre et la langue",
    categories.status === "ok" &&
      categories.categories[0]?.name === "Vulnerabilities" &&
      !categories.categories.some(({ slug }) => slug === "quantique"),
  );
  check(
    "catégorie inactive ou inconnue : introuvable",
    (await getCategoryBySlug("quantique", "fr")).status === "not_found" &&
      (await getCategoryBySlug("rien", "fr")).status === "not_found" &&
      (await getCategoryBySlug("cloud", "fr")).status === "ok",
  );
  visitAs(null);
  const cves = async (
    options: Partial<Parameters<typeof vulnerabilities.getVulnerabilityList>[0]> = {},
  ) => {
    const result = await vulnerabilities.getVulnerabilityList({ page: 1, limit: 10, ...options });
    return result.status === "ok"
      ? result.vulnerabilities.map(({ cveId }) => cveId.slice(-1)).join("")
      : "?";
  };
  check("vulnérabilités : récentes d'abord, sans date à la fin", (await cves()) === "123");
  check(
    "vulnérabilités : filtres",
    (await cves({ product: "alpha" })) === "1" &&
      (await cves({ product: "beta -client" })) === "" &&
      (await cves({ severity: "medium" })) === "2" &&
      (await cves({ exploited: false })) === "23" &&
      (await cves({ from: new Date(Date.now() - 3600_000).toISOString() })) === "1",
  );
  const cve = await vulnerabilities.getVulnerabilityByCveId("CVE-2026-0001");
  check(
    "vulnérabilité : score, produits, versions et correctifs",
    cve.status === "ok" &&
      cve.vulnerability.cvssScore === 9.8 &&
      cve.vulnerability.affectedProducts.join() === "Passerelle Alpha" &&
      cve.vulnerability.affectedVersions.join() === "1.0" &&
      cve.vulnerability.patches[0]?.url === "https://vendor.example/p" &&
      (await vulnerabilities.getVulnerabilityByCveId("CVE-2026-9999")).status === "not_found",
  );
  visitAs(ADMIN);
  const site = await getSitemapContent();
  check(
    "plan du site : contenus publics et gratuits, même demandé par l'administrateur",
    site.articles.length === 21 &&
      !site.articles.some(({ slug }) => slug === "article-test-7") &&
      !site.categories.some(({ slug }) => slug === "quantique") &&
      site.vulnerabilities.length === 3 &&
      !Number.isNaN(Date.parse(String(site.articles[0]?.updatedAt))),
  );

  // --- Favoris et historique ---------------------------------------------------------
  const { getReadingList, isBookmarked } = await import("../src/server/queries/reading-list");
  const { createReadingListRepository } =
    await import("../src/server/account/reading-list-repository");
  visitAs(READER);
  const reading = (await createReadingListRepository())!;
  for (const n of [1, 2, 3]) await reading.addBookmark(READER, article(n));
  check("favori ajouté deux fois : sans erreur", await reading.addBookmark(READER, article(1)));
  check(
    "article lisible : publié et accessible seulement",
    (await reading.canRead(article(1))) === true &&
      (await reading.canRead(article(7))) === false &&
      (await reading.canRead(article(13))) === false,
  );
  const saved = async (list: "bookmarks" | "history", page = 1, limit = 2, userId = READER) => {
    const result = await getReadingList({ list, userId, locale: "fr", page, limit });
    return result.status === "ok" ? result : null;
  };
  const bookmarks = await saved("bookmarks");
  check(
    "favoris : paginés, le dernier ajouté d'abord",
    bookmarks?.total === 3 &&
      bookmarks.totalPages === 2 &&
      bookmarks.entries.map(({ article: { slug } }) => slug).join() ===
        "article-test-3,article-test-2",
  );
  check(
    "favoris : page vidée, retour à la première",
    (await saved("bookmarks", 9))?.page === 1 &&
      (await saved("bookmarks", 9))?.entries.length === 2,
  );
  await owner.query("update public.articles set status = 'archived' where slug = 'article-test-3'");
  check("favoris : un article dépublié disparaît", (await saved("bookmarks"))?.total === 2);
  await owner.query(
    "update public.articles set status = 'published' where slug = 'article-test-3'",
  );
  check(
    "favori : présent, puis retiré",
    (await isBookmarked(READER, article(1))) &&
      (await reading.removeBookmark(READER, article(1))) &&
      !(await isBookmarked(READER, article(1))),
  );
  const readAt = "2026-01-02T03:04:05.678Z";
  await reading.saveReading(READER, article(1), new Date().toISOString());
  check(
    "historique : une relecture remplace la date",
    (await reading.saveReading(READER, article(1), readAt)) &&
      (await saved("history"))?.entries.length === 1 &&
      Date.parse((await saved("history"))!.entries[0]!.date) === Date.parse(readAt),
  );
  check(
    "écrire pour un autre : refusé",
    (await quietly(() => reading.addBookmark(PRO, article(1)))) === false &&
      (await quietly(() => reading.saveReading(PRO, article(1), readAt))) === false,
  );
  visitAs(PRO);
  check("favoris d'un autre : invisibles", (await saved("bookmarks"))?.total === 0);
  visitAs(ADMIN);
  check(
    "administrateur : seulement ses propres favoris",
    (await saved("bookmarks", 1, 2, ADMIN))?.total === 0,
  );
  visitAs(READER);
  check(
    "historique : effacé",
    (await reading.removeReading(READER, article(2))) &&
      (await reading.clearHistory(READER)) &&
      (await saved("history"))?.total === 0,
  );

  // --- Réglages ----------------------------------------------------------------------
  const { createAccountRepository } = await import("../src/server/account/settings-repository");
  const { getFollowedCategoryIds } = await import("../src/server/queries/account");
  const { getAccountSubscription } = await import("../src/server/queries/billing");
  const account = (await createAccountRepository())!;
  check(
    "profil : modifié pour soi, pas pour un autre",
    (await account.updateProfile(READER, { display_name: "Nouveau", locale: "en" })) &&
      !(await account.updateProfile(PRO, { display_name: "Pirate", locale: "en" })) &&
      (await one("select display_name from public.profiles where id = $1", [PRO])) === "Pro",
  );
  const active = (await account.listActiveCategoryIds())!;
  const inactive = await one<string>("select id from public.categories where slug = 'quantique'");
  await owner.query(
    "insert into public.user_favorite_categories (user_id, category_id) values ($1, $2)",
    [READER, inactive],
  );
  check(
    "catégories suivies : ajout répété, et sans les inactives",
    !active.includes(inactive) &&
      (await account.follow(READER, active.slice(0, 3))) &&
      (await account.follow(READER, active.slice(0, 4))) &&
      (await getFollowedCategoryIds(READER))?.length === 4 &&
      (await account.listFollowedCategoryIds(READER))?.length === 5,
  );
  check(
    "catégories : retrait",
    (await account.unfollow(READER, active.slice(0, 3))) &&
      (await getFollowedCategoryIds(READER))?.join() === active[3],
  );
  check(
    "abonnement : le sien seulement",
    (await getAccountSubscription(READER))?.plan === "free" &&
      (await getAccountSubscription(PRO)) === null,
  );

  // --- Alertes et notifications --------------------------------------------------------
  const alerts = await import("../src/server/account/alerts-repository");
  const alertReads = await import("../src/server/queries/alerts");
  const values = {
    name: "Azure",
    keywords: ["azure"],
    category_ids: active.slice(0, 2),
    min_criticality: null,
  };
  check("alerte : créée", (await alerts.saveAlert({ id: null, values }, READER)) === "ok");
  const [alert] = (await alertReads.getAlerts(READER))!;
  check(
    "alerte : mots et catégories relus",
    alert?.keywords.join() === "azure" && alert.category_ids.length === 2 && alert.is_active,
  );
  await alerts.saveAlert({ id: null, values }, READER);
  await alerts.saveAlert({ id: null, values }, READER);
  check(
    "alerte : quatrième refusée pour un compte gratuit",
    (await alerts.saveAlert({ id: null, values }, READER)) === "limit_reached",
  );
  check(
    "alerte : modifiée et mise en pause",
    (await alerts.saveAlert({ id: alert!.id, values: { ...values, name: "Test" } }, READER)) ===
      "ok" &&
      (await alerts.changeAlert({ alertId: alert!.id, intent: "pause" }, READER)) === "ok" &&
      (await alertReads.getAlerts(READER))?.[0]?.name === "Test" &&
      (await alertReads.getAlerts(READER))?.[0]?.is_active === false,
  );
  visitAs(PRO);
  check(
    "alerte d'un autre : introuvable",
    (await alerts.saveAlert({ id: alert!.id, values }, PRO)) === "not_found" &&
      (await alerts.changeAlert({ alertId: alert!.id, intent: "pause" }, PRO)) === "not_found" &&
      (await alerts.changeAlert({ alertId: alert!.id, intent: "delete" }, PRO)) === "ok" &&
      (await one("select count(*)::int from public.alerts where user_id = $1", [READER])) === 3,
  );
  visitAs(READER);
  check(
    "alerte : supprimée",
    (await alerts.changeAlert({ alertId: alert!.id, intent: "delete" }, READER)) === "ok" &&
      (await alertReads.getAlerts(READER))?.length === 2,
  );
  await alerts.saveEmailFrequency("weekly", READER);
  const weekly = await alertReads.getEmailFrequency(READER);
  await alerts.saveEmailFrequency("none", READER);
  check(
    "e-mails d'alerte : fréquence, puis arrêt sans l'oublier",
    weekly === "weekly" &&
      (await alertReads.getEmailFrequency(READER)) === "none" &&
      (await one("select alert_frequency from public.user_preferences where user_id = $1", [
        READER,
      ])) === "weekly",
  );
  await owner.query(
    `insert into public.notifications (user_id, type, title, body, article_id, created_at)
      select $1, 'new_article', title, 'Mon alerte', id, now() - (right(slug, 1)::int || ' min')::interval
      from public.articles where slug in ('article-test-1', 'article-test-2', 'article-test-3', 'article-test-13')`,
    [READER],
  );
  const inbox = async (page = 1) => {
    const result = await alertReads.getNotifications({
      userId: READER,
      locale: "fr",
      page,
      limit: 2,
    });
    return result.status === "ok" ? result : null;
  };
  const box = await inbox();
  check(
    "notifications : récentes d'abord, sans article dépublié",
    box?.totalPages === 2 &&
      box.entries[0]?.article.slug === "article-test-1" &&
      box.entries[0].alertName === "Mon alerte" &&
      (await alertReads.countUnreadNotifications(READER)) === 3,
  );
  const target = box!.entries[0]!.id;
  await alerts.changeNotifications({ intent: "read", notificationId: target }, READER);
  check(
    "notification : lue",
    (await alertReads.countUnreadNotifications(READER)) === 2 &&
      (await inbox())?.entries[0]?.isRead === true,
  );
  await alerts.changeNotifications({ intent: "remove", notificationId: target }, READER);
  await alerts.changeNotifications({ intent: "read_all" }, READER);
  check(
    "notifications : retirée, toutes lues, page vidée",
    (await alertReads.countUnreadNotifications(READER)) === 0 && (await inbox(2))?.page === 1,
  );

  // --- Administration : articles ---------------------------------------------------------
  const adminArticles = await import("../src/server/queries/admin-articles");
  const { createReviewRepository } = await import("../src/server/admin/repository");
  visitAs(ADMIN);
  const drafts = await adminArticles.listAdminArticles({ status: "pending_review", page: 1 });
  const all = await adminArticles.listAdminArticles({ status: "all", page: 2 });
  const far = await adminArticles.listAdminArticles({ status: "all", page: 50 });
  check(
    "administration : filtres, pagination et page vide",
    drafts.status === "ok" &&
      drafts.total === 1 &&
      all.status === "ok" &&
      all.total === 23 &&
      all.articles.length === 3 &&
      far.status === "ok" &&
      far.articles.length === 0 &&
      (await adminArticles.listAdminArticles({ status: "all", q: "advisory", page: 1 })).status ===
        "ok",
  );
  const review = (await createReviewRepository())!;
  const found = await review.getArticle(article(13));
  const draft = found.status === "ok" ? found.article : null;
  check("relecture : article entier", draft?.deep_analysis === "SECRETPREMIUM");
  const patch = {
    title: "Titre relu",
    glossary: [{ term: "CVE", definition: "Identifiant" }],
    reference_links: [{ label: "Avis", url: "https://vendor.example/b" }],
    potential_impacts: ["Un", "Deux, avec virgule"],
  } as unknown as Parameters<typeof review.updateArticle>[2];
  const outcomes = await Promise.all([
    review.updateArticle(article(13), draft!.updated_at, patch),
    review.updateArticle(article(13), draft!.updated_at, patch),
  ]);
  check(
    "relecture simultanée : une seule passe, l'autre est prévenue",
    outcomes.sort().join() === "conflict,updated",
  );
  const stored = await query<{ glossary: unknown; potential_impacts: string[] }>(
    "select glossary, potential_impacts from public.articles where id = $1",
    [article(13)],
  );
  check(
    "relecture : glossaire et listes enregistrés tels quels",
    JSON.stringify(stored[0]?.glossary) === '[{"term":"CVE","definition":"Identifiant"}]' &&
      stored[0]?.potential_impacts[1] === "Deux, avec virgule",
  );
  check(
    "relecture : catégories remplacées puis vidées",
    (await review.setCategories(article(13), active.slice(0, 2))) &&
      (await review.setCategories(article(13), active.slice(1, 3))) &&
      (await one("select count(*)::int from public.article_categories where article_id = $1", [
        article(13),
      ])) === 2 &&
      (await review.setCategories(article(13), [])) &&
      (await one("select count(*)::int from public.article_categories where article_id = $1", [
        article(13),
      ])) === 0,
  );
  const entry = {
    actor_id: ADMIN,
    action: "article.save",
    entity_type: "article",
    entity_id: article(13),
    metadata: { reason: "Relu" },
  } as const;
  const kept = await review.insertLog(entry);
  const rejected = await review.insertLog(entry);
  await review.markLogFailed(rejected!, entry, "conflict");
  await owner.query(
    `insert into public.ai_analyses (article_id, level, status, prompt_version, content) values
      ($1, 'quick_summary', 'completed', 'v1', '{"cve_ids":["CVE-2026-0001"],"output":{"unknowns":["Origine"]}}')`,
    [article(13)],
  );
  const sheet = await adminArticles.getAdminArticle(article(13), "fr");
  check(
    "fiche d'administration : historique réussi, auteur, CVE et inconnues",
    kept !== null &&
      sheet.status === "ok" &&
      sheet.detail.history.length === 1 &&
      sheet.detail.history[0]?.actorName === "Admin Test" &&
      sheet.detail.history[0].reason === "Relu" &&
      sheet.detail.cveIds.join() === "CVE-2026-0001" &&
      sheet.detail.unknowns.join() === "Origine" &&
      sheet.detail.translation === null &&
      !sheet.detail.categories.some(({ id }) => id === inactive),
  );
  check(
    "fiche d'administration : article inconnu",
    (await adminArticles.getAdminArticle(NOBODY, "fr")).status === "not_found",
  );
  await owner.query(
    "insert into public.alerts (user_id, name, keywords, created_at) values ($1, 'T', '{article}', now() - interval '9 days')",
    [PRO],
  );
  await owner.query("update public.articles set published_at = now() where id = $1", [article(5)]);
  check(
    "publication : les lecteurs concernés sont prévenus",
    (await review.sendAlerts(article(5))) &&
      (await one("select count(*)::int from public.notifications where user_id = $1", [PRO])) === 1,
  );
  visitAs(READER);
  const forged = (await createReviewRepository())!;
  const version5 = await one<string>(
    "select to_json(updated_at)#>>'{}' from public.articles where id = $1",
    [article(5)],
  );
  check(
    "lecteur : ne peut ni modifier un article, ni voir les brouillons",
    (await quietly(() => forged.updateArticle(article(5), version5, patch))) !== "updated" &&
      (await one("select title from public.articles where id = $1", [article(5)])) ===
        "Article de test 5" &&
      (await quietly(async () => {
        const seen = await adminArticles.listAdminArticles({ status: "pending_review", page: 1 });
        return seen.status !== "ok" || seen.total === 0;
      })),
  );

  // --- Administration : traduction ---------------------------------------------------------
  const { createTranslationRepository } =
    await import("../src/server/admin/translation-repository");
  visitAs(ADMIN);
  const translations = (await createTranslationRepository())!;
  const translation = {
    title: "English",
    glossary: [{ term: "a", definition: "b" }],
    status: "pending_review",
    source_fingerprint: "0".repeat(64),
  } as unknown as Parameters<typeof translations.saveTranslation>[2];
  check(
    "traduction : créée une seule fois",
    (await translations.saveTranslation(article(13), null, translation)) === "created" &&
      (await translations.saveTranslation(article(13), null, translation)) === "conflict",
  );
  const readBack = await translations.getTranslation(article(13));
  const row = readBack.status === "ok" ? readBack.translation : null;
  check(
    "traduction : modifiée, puis version dépassée refusée",
    row?.glossary.length === 1 &&
      (await translations.saveTranslation(article(13), row.updated_at, translation)) ===
        "updated" &&
      (await translations.saveTranslation(article(13), row.updated_at, translation)) === "conflict",
  );
  const stale = await adminArticles.getAdminArticle(article(13), "fr");
  check(
    "traduction : français modifié depuis, signalé",
    stale.status === "ok" && stale.detail.translation?.isStale === true,
  );

  // --- Administration : sources, catégories, utilisateurs --------------------------------------
  const { createSourceRepository } = await import("../src/server/admin/source-repository");
  const sourceReads = await import("../src/server/queries/admin-sources");
  const sources = (await createSourceRepository())!;
  const content = {
    name: "Autre",
    kind: "rss",
    url: null,
    feed_url: "https://autre.example/rss",
    gmail_label: null,
    reliability: 3,
    is_active: true,
  } as const;
  check(
    "source : créée, identifiant déjà pris signalé",
    (await sources.insertSource({ ...content, id: NOBODY, slug: "autre" })) === "created" &&
      (await sources.insertSource({ ...content, id: article(99), slug: "autre" })) === "slug_taken",
  );
  await owner.query(
    `insert into public.ingest_items (source_id, url_hash, status, received_at, title) values
      ($1, repeat('a', 64), 'failed', now(), 'Échec'),
      ($1, repeat('b', 64), 'failed', now() - interval '40 days', 'Ancien'),
      ($1, repeat('c', 64), 'processed', now() - interval '1 day', 'Reçu')`,
    [SOURCE],
  );
  const sourceList = await sourceReads.listAdminSources();
  const read = await sourceReads.getAdminSource(NOBODY);
  check(
    "sources : dernier envoi et échecs récents",
    sourceList?.length === 2 &&
      sourceList[0]?.lastReceivedAt === null &&
      sourceList[1]?.recentFailures === 1 &&
      sourceList[1].lastReceivedAt !== null,
  );
  check(
    "source : flux lisible par l'administration, version contrôlée",
    read.status === "ok" &&
      read.source.feed_url === "https://autre.example/rss" &&
      (await sources.updateSource(NOBODY, read.source.updated_at, { ...content, name: "B" })) ===
        "updated" &&
      (await sources.updateSource(NOBODY, read.source.updated_at, content)) === "conflict",
  );

  const { createCategoryRepository } = await import("../src/server/admin/category-repository");
  const { listAdminCategories, getAdminCategory } =
    await import("../src/server/queries/admin-categories");
  const categoryRepository = (await createCategoryRepository())!;
  const texts = {
    fr: { name: "Nouvelle", description: null },
    en: { name: "New", description: "Text" },
  };
  check(
    "catégorie : créée avec ses textes, identifiant pris signalé",
    (await categoryRepository.insertCategory({
      id: NOBODY,
      slug: "nouvelle",
      sort_order: 99,
      is_active: false,
    })) === "created" &&
      (await categoryRepository.saveTexts(NOBODY, texts)) &&
      (await categoryRepository.saveTexts(NOBODY, {
        ...texts,
        en: { name: "Newer", description: null },
      })) &&
      (await categoryRepository.insertCategory({
        id: article(98),
        slug: "nouvelle",
        sort_order: 1,
        is_active: true,
      })) === "slug_taken",
  );
  const category = await getAdminCategory(NOBODY);
  check(
    "catégorie : relue, modifiée, version dépassée refusée",
    category.status === "ok" &&
      category.category.texts.en?.name === "Newer" &&
      (await categoryRepository.updateCategory(NOBODY, category.category.updated_at, {
        sort_order: 1,
        is_active: true,
      })) === "updated" &&
      (await categoryRepository.updateCategory(NOBODY, category.category.updated_at, {
        sort_order: 2,
        is_active: true,
      })) === "conflict" &&
      (await getAdminCategory(article(97))).status === "not_found" &&
      (await listAdminCategories())?.some(({ slug }) => slug === "quantique") === true,
  );

  const userReads = await import("../src/server/queries/admin-users");
  const { createUserRepository } = await import("../src/server/admin/user-repository");
  const users = (await createUserRepository())!;
  const everyone = await userReads.listAdminUsers({ page: 1 });
  const proOnly = await userReads.listAdminUsers({ page: 1, role: "pro", q: "pro@" });
  check(
    "utilisateurs : liste, recherche et rôle",
    everyone.status === "ok" &&
      everyone.total === 3 &&
      proOnly.status === "ok" &&
      proOnly.users[0]?.email === "pro@example.test" &&
      proOnly.users.length === 1,
  );
  const role = await users.getUserRole(PRO);
  await users.insertLog({
    actor_id: ADMIN,
    action: "user.role",
    entity_type: "user",
    entity_id: PRO,
    metadata: { from: "pro", to: "business" },
  });
  check(
    "rôle : changé une fois, version dépassée refusée",
    role.status === "ok" &&
      (await users.updateUserRole(PRO, role.version, "business", ADMIN)) === "updated" &&
      (await users.updateUserRole(PRO, role.version, "free", ADMIN)) === "conflict",
  );
  const person = await userReads.getAdminUser(PRO);
  check(
    "utilisateur : fiche et historique",
    person.status === "ok" &&
      person.detail.user.role === "business" &&
      person.detail.history[0]?.to === "business" &&
      person.detail.history[0].actorName === "Admin Test" &&
      (await userReads.getAdminUser(NOBODY)).status === "not_found",
  );
  visitAs(READER);
  const promoted = (await createUserRepository())!;
  const own = await promoted.getUserRole(READER);
  check(
    "lecteur : ne peut ni changer son rôle, ni lister les comptes, ni créer une source",
    own.status === "ok" &&
      (await quietly(() => promoted.updateUserRole(READER, own.version, "admin", READER))) !==
        "updated" &&
      (await one("select role from public.user_roles where user_id = $1", [READER])) === "free" &&
      (await quietly(() => userReads.listAdminUsers({ page: 1 }))).status !== "ok" &&
      (await quietly(async () =>
        (await createSourceRepository())!.insertSource({
          ...content,
          id: article(96),
          slug: "pirate",
        }),
      )) === "error",
  );

  // --- Suivi ------------------------------------------------------------------------------------
  const monitoring = await import("../src/server/queries/admin-monitoring");
  visitAs(ADMIN);
  await owner.query(`
    insert into public.ai_analyses (level, status, prompt_version, estimated_cost_usd, ingest_item_id, created_at)
      select 'quick_summary', (case when n % 100 = 0 then 'failed' else 'completed' end)::public.ai_analysis_status,
        'v1', case when n = 1 then null else 0.001 end,
        (select id from public.ingest_items where title = 'Échec'), now()
      from generate_series(1, 2500) n;
    insert into public.ai_analyses (level, status, prompt_version, estimated_cost_usd, created_at)
      values ('quick_summary', 'completed', 'v1', 500, now() - interval '70 days');
    insert into public.automation_logs (run_id, workflow_name, status, error_details, source_id)
      values ('r1', 'Veille', 'failed', '{"code":"x"}', '${SOURCE}');`);
  const { usage } = await monitoring.getMonthlyAiCost();
  check(
    "coût du mois : toutes les lignes du mois, sans les anciennes",
    usage?.totalUsd === 2.499 && usage.analyses === 2501 && usage.failures === 25,
  );
  const items = await monitoring.getMonitoringRows({ view: "items", status: "attention", page: 1 });
  const analyses = await monitoring.getMonitoringRows({
    view: "analyses",
    status: "failed",
    page: 2,
  });
  const logs = await monitoring.getMonitoringRows({ view: "logs", status: "all", page: 1 });
  check(
    "suivi : éléments en échec avec leur source",
    items?.view === "items" &&
      items.rows.length === 2 &&
      items.rows[0]?.sourceName === "Source test",
  );
  check(
    "suivi : analyses en échec, titre et nombre de pages",
    analyses?.view === "analyses" &&
      analyses.totalPages === 2 &&
      analyses.rows.length === 5 &&
      analyses.rows[0]?.title === "Échec",
  );
  check(
    "suivi : journal et page au-delà de la dernière",
    logs?.view === "logs" &&
      logs.rows[0]?.error_details?.code === "x" &&
      (await monitoring.getMonitoringRows({ view: "logs", status: "all", page: 9 }))?.rows
        .length === 0,
  );
  check("newsletter : chiffres", (await monitoring.getNewsletterStats())?.confirmed === 0);
  visitAs(READER);
  check(
    "suivi : rien pour un lecteur",
    (await monitoring.getMonitoringRows({ view: "items", status: "all", page: 1 }))?.rows.length ===
      0 && (await quietly(() => monitoring.getNewsletterStats())) === null,
  );

  // --- Traitements : IA et n8n --------------------------------------------------------------------
  visitAs(null);
  const { createAiAnalysisRepository } = await import("../src/server/ai/repository");
  const { createAutomationRepository } = await import("../src/server/automation/repository");
  const ai = createAiAnalysisRepository()!;
  const analysis = {
    article_id: null,
    ingest_item_id: null,
    level: "quick_summary",
    status: "completed",
    content: { fingerprint: "empreinte" },
    model: "m",
    prompt_version: "v1",
    input_tokens: 1,
    output_tokens: 2,
    estimated_cost_usd: 0.000123,
    error_message: null,
  } as const;
  const inserted = await ai.insertAnalysis(analysis);
  const newArticle = {
    slug: "nouvel-article",
    status: "pending_review",
    criticality: "low",
    source_id: SOURCE,
    source_url: "https://vendor.example/nouveau",
    source_name: "Source",
    original_locale: "en",
    original_title: "T",
    original_summary: null,
    original_content: null,
    image_url: null,
    image_credit: null,
    title: "T",
    summary: "S",
    technical_analysis: null,
    deep_analysis: null,
    potential_impacts: [],
    affected_audiences: [],
    defensive_recommendations: ["a"],
    reference_links: [{ label: "x", url: "https://x.example" }],
    glossary: [{ term: "t", definition: "d" }],
    confirmed_facts: [],
    hypotheses: [],
    is_featured: false,
    is_premium: false,
    published_at: null,
    created_by: null,
    validated_by: null,
    validated_at: null,
  } as unknown as Parameters<typeof ai.insertArticle>[0];
  const created = await ai.insertArticle(newArticle);
  check(
    "IA : article créé, retrouvé par son adresse et son identifiant",
    "id" in inserted &&
      "id" in created &&
      (await ai.findArticleBySourceUrl("https://vendor.example/nouveau"))?.id === created.id &&
      (await ai.findArticleBySourceUrl("https://vendor.example/absent")) === null &&
      (await ai.slugExists("nouvel-article")) &&
      !(await ai.slugExists("libre")) &&
      (await ai.addArticleCategory(created.id, active[0]!)) &&
      (await ai.updateAnalysis(inserted.id, { article_id: created.id })),
  );
  check(
    "IA : analyse retrouvée par son empreinte, doublon refusé",
    (await ai.findCompletedAnalysisByFingerprint("empreinte"))?.article_id ===
      ("id" in created ? created.id : "") &&
      (await ai.findCompletedAnalysisByFingerprint("autre")) === null &&
      "error" in (await quietly(() => ai.insertArticle(newArticle))),
  );
  check(
    "IA : catégorie active seulement, dépense du mois",
    (await ai.findCategoryIdBySlug("cloud")) !== null &&
      (await ai.findCategoryIdBySlug("quantique")) === null &&
      Math.abs(
        ((await ai.getMonthlySpendUsd(new Date(Date.now() - 3600_000).toISOString())) ?? 0) -
          2.499123,
      ) < 1e-9,
  );
  const automation = createAutomationRepository()!;
  const item = {
    source_id: SOURCE,
    external_id: null,
    canonical_url: "https://vendor.example/i",
    url_hash: "d".repeat(64),
    content_hash: null,
    title: "Élément",
    excerpt: null,
    raw_payload: { processingStartedAt: "2026-01-01T00:00:00.000Z" },
    status: "processing",
    attempts: 1,
  } as const;
  const received = await automation.insertIngestItem(item);
  const itemId = received.status === "created" ? received.id : "";
  const lookup = await automation.findIngestItemByUrlHash(item.url_hash);
  check(
    "n8n : élément reçu une seule fois",
    received.status === "created" &&
      (await automation.insertIngestItem(item)).status === "duplicate" &&
      lookup.status === "ok" &&
      lookup.item.processingStartedAt === "2026-01-01T00:00:00.000Z" &&
      (await automation.findIngestItemByUrlHash("e".repeat(64))).status === "not_found",
  );
  const claims = await Promise.all(
    [1, 2, 3].map(() =>
      automation.claimIngestItem(
        { id: itemId, status: "processing", attempts: 1 },
        { attempts: 2, raw_payload: { processingStartedAt: "2026-02-01T00:00:00.000Z" } },
      ),
    ),
  );
  check("n8n : une seule reprise simultanée", claims.sort().join() === "claimed,lost,lost");
  const log = await automation.insertAutomationLog({
    run_id: "r2",
    workflow_name: "Veille",
    step: null,
    status: "success",
    source_id: null,
    ingest_item_id: itemId,
    article_id: null,
    message: null,
    error_details: { a: [1] },
    duration_ms: 5,
  });
  const sourceFound = await automation.findSourceBySlug("source-test");
  check(
    "n8n : journal, source et existence",
    log.status === "created" &&
      Number.isInteger(log.id) &&
      sourceFound.status === "ok" &&
      sourceFound.source.isActive &&
      (await automation.findSourceBySlug("rien")).status === "not_found" &&
      (await automation.updateIngestItem(itemId, { status: "processed" })) &&
      !(await automation.updateIngestItem(NOBODY, { status: "processed" })) &&
      JSON.stringify(await automation.recordExists("ingest_items", itemId)) ===
        '{"status":"ok","exists":true}' &&
      JSON.stringify(await automation.recordExists("articles", itemId)) ===
        '{"status":"ok","exists":false}',
  );

  // --- Traitements : e-mails, newsletter, notifications ---------------------------------------------
  const emails = await import("../src/server/email/store");
  const newsletter = await import("../src/server/newsletter/store");
  const { hashToken } = await import("../src/server/newsletter/subscription");
  const push = await import("../src/server/push/store");
  const signup = newsletter.createSubscriptionRepository()!;
  const request = {
    email: "abonne@example.test",
    locale: "fr",
    tokenHash: hashToken("jeton"),
    visitorHash: "a".repeat(64),
  } as const;
  const sent = await signup.request(request);
  await signup.release(request.tokenHash);
  await signup.request(request);
  check(
    "newsletter : demande, confirmation unique",
    sent === "send" &&
      (await newsletter.confirmSubscription("faux")) === "unknown_token" &&
      (await newsletter.confirmSubscription("jeton")) === "ok",
  );
  const unsubscribeToken = await one<string>(
    "select unsubscribe_token from public.newsletter_subscribers",
  );
  check(
    "newsletter : désinscription",
    (await emails.unsubscribe(unsubscribeToken, "newsletter")) === "ok" &&
      (await emails.unsubscribe(NOBODY, "newsletter")) === "unknown_token" &&
      (await emails.unsubscribe(NOBODY, "alerts")) === "unknown_token",
  );
  check(
    "newsletter : envoi, rien à distribuer",
    Array.isArray(await newsletter.createNewsletterStore()!.claim()),
  );

  await owner.query(
    "update public.user_preferences set email_notifications = true, alert_frequency = 'instant' where user_id = $1",
    [PRO],
  );
  await owner.query("update public.notifications set created_at = now() where user_id = $1", [PRO]);
  const alertStore = emails.createAlertEmailStore()!;
  const [mail] = await alertStore.claim();
  check(
    "e-mail d'alerte : réservé avec ses articles, une seule fois",
    mail?.email === "pro@example.test" &&
      mail.total === 1 &&
      mail.articles[0]?.slug === "article-test-5" &&
      (await alertStore.claim()).length === 0,
  );
  await alertStore.finish(mail!.emailId, "gone");
  check(
    "e-mail d'alerte : issue enregistrée",
    (await one("select status::text from public.alert_emails")) === "rejected",
  );

  const [session] = await query<{ id: string }>(
    `insert into auth.sessions (user_id, token, not_after) values ($1, 'x', now() + interval '1 day') returning id`,
    [PRO],
  );
  const device = { userId: PRO, sessionId: session!.id };
  const endpoint = "https://fcm.googleapis.com/fcm/send/essai";
  await push.savePushDevice(device, { endpoint, keys: { p256dh: "P", auth: "A" } });
  await owner.query(
    `insert into public.notifications (user_id, type, title, body, article_id, created_at)
      values ($1, 'new_article', 'T', 'Alerte', $2, now() + interval '1 second')`,
    [PRO, article(5)],
  );
  const hasDevice = await push.hasPushDevice(device, endpoint);
  await new Promise((resolve) => setTimeout(resolve, 1200));
  const pushStore = push.createPushStore()!;
  const [message] = await pushStore.claim();
  await pushStore.finish(message?.emailId ?? NOBODY, "sent");
  check(
    "notification sur l'appareil : réservée puis envoyée",
    hasDevice &&
      message?.subscription.endpoint === endpoint &&
      message.subscription.keys.p256dh === "P" &&
      message.total === 1 &&
      (await one("select status::text from public.push_messages")) === "sent",
  );
  await push.deletePushDevice(PRO, endpoint);
  check("notification sur l'appareil : arrêt", !(await push.hasPushDevice(device, endpoint)));

  // --- Base injoignable -----------------------------------------------------------------------------
  await getDatabase()!.close();
  const env = getServerEnv();
  env.DATABASE_URL = "postgresql://personne:x@127.0.0.1:1/rien";
  await quietly(async () => {
    visitAs(READER);
    check(
      "base injoignable : pages indisponibles, sans plantage",
      (await news.getArticleList({ locale: "fr", page: 1, limit: 3 })).status === "unavailable" &&
        (await detail("article-test-1")) === null &&
        (await getCategoryList("fr")).status === "unavailable" &&
        (await saved("bookmarks")) === null &&
        (await alertReads.countUnreadNotifications(READER)) === 0 &&
        (await alerts.saveAlert({ id: null, values }, READER)) === "unavailable" &&
        (await adminArticles.listAdminArticles({ status: "all", page: 1 })).status ===
          "unavailable" &&
        (await createAiAnalysisRepository()!.getMonthlySpendUsd("2026-01-01T00:00:00Z")) === null &&
        (await createAiAnalysisRepository()!.slugExists("x")) &&
        (await createAutomationRepository()!.findSourceBySlug("x")).status === "error" &&
        (await emails.unsubscribe(NOBODY, "alerts")) === "unavailable",
    );
    check(
      "base injoignable : le plan du site échoue plutôt que de se vider",
      await getSitemapContent().then(
        () => false,
        () => true,
      ),
    );
  });
  await getDatabase()!.close();
  env.DATABASE_URL = undefined;
  check(
    "base non configurée : pages indisponibles",
    (await news.getArticleList({ locale: "fr", page: 1, limit: 3 })).status === "unavailable" &&
      createAiAnalysisRepository() === null &&
      emails.createAlertEmailStore() === null,
  );
});

console.log(`${passed}/${passed + failed} contrôles réussis (lectures et écritures, base jetable)`);
process.exit(failed === 0 ? 0 : 1);
