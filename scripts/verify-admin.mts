import { isProtectedPath } from "../src/lib/auth/paths";
import { resolveContentLanguage } from "../src/lib/content/language";
import {
  adminArticlePath,
  adminListHref,
  adminMonitoringHref,
  switchLocalePath,
} from "../src/lib/content/paths";
import {
  allowedIntents,
  parseAdminFilters,
  parseReviewForm,
  toFormValues,
} from "../src/lib/validation/admin";
import { parseSourceForm, toSourceFormValues } from "../src/lib/validation/admin-sources";
import { parseMonitoringFilters } from "../src/lib/validation/admin-monitoring";
import type { AdminLogEntry } from "../src/server/admin/log";
import { saveSource, type SourceRepository } from "../src/server/admin/sources";
import { isIngestStuck } from "../src/server/automation/ingest";
import {
  reviewArticle,
  type ArticlePatch,
  type ReviewRepository,
} from "../src/server/admin/review";
import type { ArticleRow, SourceRow } from "../src/types/database";

/**
 * Vérification de l'administration (Phase 7) sans réseau ni écriture en base :
 * saisie, transitions, conflits, journalisation et langue affichée.
 *
 * Exécution : npm run verify:admin
 */

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean): void {
  if (condition) {
    passed += 1;
    return;
  }

  failed += 1;
  console.error(`ÉCHEC : ${name}`);
}

const NOW = new Date("2026-12-24T10:00:00.000Z");
const ARTICLE_ID = "33333333-3333-4333-8333-333333333333";
const CATEGORY_ID = "55555555-5555-4555-8555-555555555555";
const ADMIN_ID = "66666666-6666-4666-8666-666666666666";
const VERSION = "2026-12-20T08:00:00.123456+00:00";

const ARTICLE: ArticleRow = {
  id: ARTICLE_ID,
  slug: "faille-routeur",
  status: "pending_review",
  criticality: "high",
  source_id: null,
  source_url: "https://vendor.example/advisory",
  source_name: "Éditeur",
  original_locale: "en",
  original_title: "Router flaw",
  original_summary: null,
  original_content: null,
  image_url: null,
  image_credit: null,
  title: "Faille dans un routeur",
  summary: "Résumé de la faille.",
  technical_analysis: "Analyse.\n\nSuite.",
  deep_analysis: null,
  potential_impacts: ["Interruption de service", "Fuite\nde données"],
  affected_audiences: [],
  defensive_recommendations: ["Appliquer le correctif"],
  reference_links: [{ label: "Avis | Éditeur", url: "https://vendor.example/advisory" }],
  glossary: [{ term: "Routeur", definition: "Équipement réseau | niveau 3" }],
  confirmed_facts: ["La version 1.2 est affectée"],
  hypotheses: [],
  is_featured: false,
  is_premium: false,
  view_count: 0,
  published_at: null,
  created_by: null,
  validated_by: null,
  validated_at: null,
  created_at: VERSION,
  updated_at: VERSION,
};

function makeForm(overrides: Record<string, string | string[] | null> = {}): FormData {
  const values: Record<string, string | string[] | null> = {
    ...toFormValues(ARTICLE),
    articleId: ARTICLE_ID,
    version: VERSION,
    intent: "save",
    criticality: "high",
    categoryIds: [CATEGORY_ID],
    ...overrides,
  };
  const form = new FormData();

  for (const [key, value] of Object.entries(values)) {
    for (const entry of value === null ? [] : [value].flat()) {
      form.append(key, entry);
    }
  }

  return form;
}

type State = {
  article: ArticleRow | null;
  logs: AdminLogEntry[];
  outcomes: string[];
  patches: ArticlePatch[];
  categories: string[] | null;
  events: string[];
  failLog: boolean;
  updateResult: "updated" | "conflict" | "error";
  failCategories: boolean;
};

function setup(overrides: Partial<State> = {}) {
  const state: State = {
    article: ARTICLE,
    logs: [],
    outcomes: [],
    patches: [],
    categories: null,
    events: [],
    failLog: false,
    updateResult: "updated",
    failCategories: false,
    ...overrides,
  };
  const repository: ReviewRepository = {
    async getArticle() {
      return state.article ? { status: "ok", article: state.article } : { status: "not_found" };
    },
    async insertLog(entry) {
      if (state.failLog) return null;
      state.events.push("log");
      state.logs.push(entry);
      return state.logs.length;
    },
    async markLogFailed(_id, _entry, outcome) {
      state.outcomes.push(outcome);
    },
    async updateArticle(_id, version, patch) {
      state.events.push("update");
      if (version !== state.article?.updated_at) return "conflict";
      if (state.updateResult === "updated") state.patches.push(patch);
      return state.updateResult;
    },
    async setCategories(_id, categoryIds) {
      if (state.failCategories) return false;
      state.categories = categoryIds;
      return true;
    },
  };

  return { state, deps: { repository, actorId: ADMIN_ID, now: () => NOW } };
}

async function run(form: FormData, overrides: Partial<State> = {}) {
  const { state, deps } = setup(overrides);
  const parsed = parseReviewForm(form);

  if (!parsed.ok) {
    throw new Error(`Formulaire refusé : ${JSON.stringify(parsed.fieldErrors)}`);
  }

  return { state, result: await reviewArticle(parsed.request, deps) };
}

function errorsOf(form: FormData): Record<string, string | undefined> {
  const parsed = parseReviewForm(form);
  return parsed.ok ? {} : parsed.fieldErrors;
}

// --- Saisie -------------------------------------------------------------------

{
  const parsed = parseReviewForm(makeForm());
  const content = parsed.ok ? parsed.request.content : null;

  check(
    "saisie : aller-retour fidèle des textes et des listes",
    content?.title === ARTICLE.title &&
      content.technical_analysis === ARTICLE.technical_analysis &&
      JSON.stringify(content.defensive_recommendations) ===
        JSON.stringify(ARTICLE.defensive_recommendations),
  );
  check(
    "saisie : élément multiligne conservé en un seul élément",
    JSON.stringify(content?.potential_impacts) ===
      JSON.stringify(["Interruption de service", "Fuite de données"]),
  );
  check(
    "saisie : barre verticale dans un libellé ou une définition",
    JSON.stringify(content?.reference_links) === JSON.stringify(ARTICLE.reference_links) &&
      JSON.stringify(content?.glossary) === JSON.stringify(ARTICLE.glossary),
  );
}

{
  const parsed = parseReviewForm(
    makeForm({ hypotheses: "Une\r\n\r\n  Deux  \r\nUne", isPremium: "on", criticality: "" }),
  );
  check(
    "saisie : retours Windows, lignes vides et doublons nettoyés",
    parsed.ok && JSON.stringify(parsed.request.content?.hypotheses) === '["Une","Deux"]',
  );
  check(
    "saisie : premium coché, criticité vide",
    parsed.ok &&
      parsed.request.content?.is_premium === true &&
      parsed.request.content.criticality === null,
  );
}

check("saisie : titre requis", errorsOf(makeForm({ title: "  " })).title === "required");
check("saisie : résumé requis", errorsOf(makeForm({ summary: "" })).summary === "required");
check(
  "saisie : titre trop long",
  errorsOf(makeForm({ title: "a".repeat(301) })).title === "too_long",
);
check(
  "saisie : trop d'éléments",
  errorsOf(makeForm({ hypotheses: Array.from({ length: 11 }, (_, i) => `h${i}`).join("\n") }))
    .hypotheses === "too_many",
);
for (const [label, line] of [
  ["sans URL", "Avis éditeur"],
  ["en http", "Avis | http://vendor.example"],
  ["en javascript", "Avis | javascript:alert(1)"],
] as const) {
  check(
    `saisie : référence ${label} signalée`,
    errorsOf(makeForm({ reference_links: line })).reference_links === "invalid_line",
  );
}
check(
  "saisie : glossaire sans définition signalé",
  errorsOf(makeForm({ glossary: "Routeur" })).glossary === "invalid_line",
);
check(
  "saisie : motif de rejet requis",
  errorsOf(makeForm({ intent: "reject", reason: " " })).reason === "required",
);
check(
  "saisie : rejet possible malgré un contenu invalide",
  parseReviewForm(makeForm({ intent: "reject", reason: "Hors sujet", title: "" })).ok,
);
for (const field of ["articleId", "intent", "version"]) {
  check(
    `saisie : ${field} falsifié refusé`,
    errorsOf(makeForm({ [field]: "'; drop" })).form === "invalid",
  );
}
check(
  "saisie : catégorie falsifiée refusée",
  errorsOf(makeForm({ categoryIds: ["x"] })).form === "invalid",
);

// --- Transitions --------------------------------------------------------------

check(
  "transitions : actions autorisées par statut",
  allowedIntents("pending_review").join() === "save,publish,reject" &&
    allowedIntents("draft").join() === "save,publish,reject" &&
    allowedIntents("published").join() === "save,to_review" &&
    allowedIntents("rejected").join() === "to_review" &&
    allowedIntents("archived").join() === "to_review",
);

{
  const { state, result } = await run(makeForm({ title: "Titre corrigé" }));
  const patch = state.patches[0];
  check(
    "enregistrer : contenu écrit, statut et validation inchangés",
    result.status === "ok" &&
      patch?.title === "Titre corrigé" &&
      patch.status === undefined &&
      patch.validated_by === undefined &&
      state.categories?.join() === CATEGORY_ID,
  );
  check(
    "enregistrer : journal avec auteur et champs modifiés",
    state.logs[0]?.actor_id === ADMIN_ID &&
      state.logs[0].action === "article.save" &&
      state.logs[0].entity_id === ARTICLE_ID &&
      JSON.stringify(state.logs[0].metadata.changed_fields) === '["title","potential_impacts"]',
  );
}

{
  const { state, result } = await run(makeForm({ intent: "publish", title: "Version finale" }));
  const patch = state.patches[0];
  check(
    "publier : corrections, date et validateur écrits ensemble",
    result.status === "ok" &&
      patch?.status === "published" &&
      patch.title === "Version finale" &&
      patch.published_at === NOW.toISOString() &&
      patch.validated_by === ADMIN_ID &&
      patch.validated_at === NOW.toISOString(),
  );
  check("publier : journal écrit avant l'article", state.events.join() === "log,update");
}

const PUBLISHED: ArticleRow = {
  ...ARTICLE,
  status: "published",
  published_at: "2026-12-21T08:00:00+00:00",
  validated_by: "77777777-7777-4777-8777-777777777777",
  validated_at: "2026-12-21T08:00:00+00:00",
};

{
  const { state } = await run(makeForm(), { article: PUBLISHED });
  check(
    "corriger un publié : revalidé, date de publication conservée",
    state.patches[0]?.validated_by === ADMIN_ID && state.patches[0].published_at === undefined,
  );
}

{
  const { state } = await run(makeForm({ intent: "to_review" }), { article: PUBLISHED });
  const patch = state.patches[0];
  check(
    "dépublier : validation effacée, contenu intact",
    patch?.status === "pending_review" &&
      patch.published_at === null &&
      patch.validated_by === null &&
      patch.validated_at === null &&
      patch.title === undefined &&
      state.categories === null,
  );
}

{
  const { state } = await run(makeForm({ intent: "reject", reason: " Hors sujet " }));
  check(
    "rejeter : statut et motif journalisé",
    state.patches[0]?.status === "rejected" && state.logs[0]?.metadata.reason === "Hors sujet",
  );
}

{
  const { state, result } = await run(makeForm({ intent: "publish" }), {
    article: { ...ARTICLE, status: "rejected" },
  });
  check(
    "transition interdite : rien n'est écrit",
    result.status === "invalid_transition" && state.events.length === 0,
  );
}

// --- Conflits et pannes -------------------------------------------------------

{
  const { state, result } = await run(makeForm(), {
    article: { ...ARTICLE, updated_at: "2026-12-24T09:59:00+00:00" },
  });
  check(
    "conflit déjà visible : rien n'est écrit",
    result.status === "conflict" && state.events.length === 0,
  );
}

{
  const { state, result } = await run(makeForm(), { updateResult: "conflict" });
  check(
    "conflit pendant l'écriture : journal annoté, catégories intactes",
    result.status === "conflict" &&
      state.outcomes.join() === "conflict" &&
      state.categories === null,
  );
}

{
  const { state, result } = await run(makeForm(), { failLog: true });
  check(
    "journal indisponible : article non modifié",
    result.status === "unavailable" && state.patches.length === 0,
  );
}

{
  const { state, result } = await run(makeForm(), { updateResult: "error" });
  check(
    "erreur d'écriture : signalée et annotée",
    result.status === "unavailable" && state.outcomes.join() === "error",
  );
}

{
  const { result } = await run(makeForm(), { failCategories: true });
  check("catégories en échec : signalé", result.status === "categories_failed");
}

{
  const { result } = await run(makeForm(), { article: null });
  check("article absent", result.status === "not_found");
}

// --- Filtres, chemins et langue -----------------------------------------------

check(
  "filtres : articles à relire par défaut, valeurs invalides ignorées",
  parseAdminFilters({}).status === "pending_review" &&
    parseAdminFilters({ status: "all" }).status === "all" &&
    parseAdminFilters({ status: "x" }).status === "pending_review" &&
    parseAdminFilters({ criticality: "x", page: "-1" }).criticality === undefined &&
    parseAdminFilters({ page: "-1" }).page === 1,
);
check(
  "chemins : liste filtrée et fiche",
  adminListHref("fr", { status: "pending_review", page: 1 }) === "/fr/admin" &&
    adminListHref("en", { status: "all", page: 2 }) === "/en/admin?status=all&page=2" &&
    adminArticlePath("fr", ARTICLE_ID) === `/fr/admin/articles/${ARTICLE_ID}`,
);
check(
  "chemins : changement de langue sur une fiche",
  switchLocalePath(`/fr/admin/articles/${ARTICLE_ID}`, "en") === `/en/admin/articles/${ARTICLE_ID}`,
);
check(
  "accès : /admin protégé par le proxy, pages publiques non",
  isProtectedPath("/fr/admin") &&
    isProtectedPath(`/en/admin/articles/${ARTICLE_ID}`) &&
    isProtectedPath("/fr/tableau-de-bord") &&
    !isProtectedPath("/fr/actualites") &&
    !isProtectedPath("/fr/administration"),
);
check(
  "langue : texte français sans mention sur /fr, signalé sur /en",
  !resolveContentLanguage("fr", false).isFallback &&
    resolveContentLanguage("en", false).isFallback &&
    resolveContentLanguage("en", false).contentLocale === "fr" &&
    !resolveContentLanguage("en", true).isFallback,
);

// --- Sources --------------------------------------------------------------------

{
  const SOURCE: SourceRow = {
    id: "77777777-7777-4777-8777-777777777777",
    name: "CERT-FR",
    slug: "cert-fr",
    kind: "official",
    url: "https://www.cert.ssi.gouv.fr/",
    feed_url: "https://www.cert.ssi.gouv.fr/feed/",
    gmail_label: null,
    reliability: 5,
    is_active: true,
    last_fetched_at: null,
    created_at: VERSION,
    updated_at: VERSION,
  };
  const sourceForm = (overrides: Record<string, string | null> = {}) => {
    const form = new FormData();
    const values = { ...toSourceFormValues(SOURCE), isActive: "on", ...overrides };
    for (const [key, value] of Object.entries(values)) if (value !== null) form.set(key, value);
    return form;
  };
  const editForm = (overrides: Record<string, string | null> = {}) =>
    sourceForm({ sourceId: SOURCE.id, version: VERSION, ...overrides });
  const errors = (form: FormData) => {
    const parsed = parseSourceForm(form);
    return parsed.ok ? {} : parsed.fieldErrors;
  };
  const save = async (
    form: FormData,
    options: {
      failLog?: boolean;
      insert?: "created" | "slug_taken" | "error";
      update?: "updated" | "conflict" | "error";
    } = {},
  ) => {
    const events: string[] = [];
    const logs: AdminLogEntry[] = [];
    const writes: Record<string, unknown>[] = [];
    const repository: SourceRepository = {
      async getSource(id) {
        return id === SOURCE.id ? { status: "ok", source: SOURCE } : { status: "not_found" };
      },
      async insertLog(entry) {
        if (options.failLog) return null;
        events.push("log");
        logs.push(entry);
        return 1;
      },
      async markLogFailed(_id, _entry, outcome) {
        events.push(outcome);
      },
      async insertSource(row) {
        events.push("insert");
        writes.push(row);
        return options.insert ?? "created";
      },
      async updateSource(_id, _version, patch) {
        events.push("update");
        writes.push(patch);
        return options.update ?? "updated";
      },
    };
    const parsed = parseSourceForm(form);
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.fieldErrors));
    const result = await saveSource(parsed.request, {
      repository,
      actorId: ADMIN_ID,
      createId: () => SOURCE.id,
    });
    return { result, events, logs, writes };
  };

  check(
    "source : champs obligatoires et formats refusés",
    JSON.stringify(
      errors(
        sourceForm({
          name: " ",
          slug: "Cert FR",
          kind: "autre",
          url: "http://a.example",
          feed_url: "ftp://a.example",
          reliability: "6",
        }),
      ),
    ) ===
      JSON.stringify({
        name: "required",
        slug: "invalid",
        kind: "invalid",
        url: "invalid",
        feed_url: "invalid",
        reliability: "invalid",
      }),
  );
  check(
    "source : identifiant limité à ce que le webhook accepte (80)",
    errors(sourceForm({ slug: "a".repeat(81) })).slug === "too_long" &&
      errors(sourceForm({ slug: "a".repeat(80) })).slug === undefined,
  );
  check(
    "source : modification sans version valide refusée",
    errors(editForm({ version: "hier" })).form === "invalid" &&
      errors(editForm({ sourceId: "x" })).form === "invalid",
  );

  const created = await save(
    sourceForm({ url: "", feed_url: "", reliability: "", isActive: null, gmail_label: " A " }),
  );
  check(
    "source : création journalisée avant l'écriture, champs vides à null",
    created.result.status === "ok" &&
      created.events.join() === "log,insert" &&
      created.logs[0]?.action === "source.create" &&
      created.logs[0].entity_id === SOURCE.id &&
      JSON.stringify(created.writes[0]) ===
        JSON.stringify({
          id: SOURCE.id,
          slug: "cert-fr",
          name: "CERT-FR",
          kind: "official",
          url: null,
          feed_url: null,
          gmail_label: "A",
          reliability: null,
          is_active: false,
        }),
  );

  const taken = await save(sourceForm(), { insert: "slug_taken" });
  check(
    "source : identifiant déjà pris signalé, trace annotée",
    taken.result.status === "slug_taken" && taken.events.join() === "log,insert,conflict",
  );

  const updated = await save(editForm({ slug: "autre", isActive: null }));
  check(
    "source : identifiant jamais modifié, désactivation tracée",
    updated.result.status === "ok" &&
      !("slug" in (updated.writes[0] ?? {})) &&
      updated.writes[0]?.is_active === false &&
      JSON.stringify(updated.logs[0]?.metadata) ===
        JSON.stringify({ changed_fields: ["is_active"], is_active: false }),
  );

  const stale = await save(editForm({ version: "2026-12-19T08:00:00.000000+00:00" }));
  check(
    "source : version périmée → conflit sans écriture",
    stale.result.status === "conflict" && stale.events.length === 0,
  );
  const raced = await save(editForm(), { update: "conflict" });
  check(
    "source : modification concurrente → conflit, trace annotée",
    raced.result.status === "conflict" && raced.events.join() === "log,update,conflict",
  );
  const untraced = await save(editForm(), { failLog: true });
  check(
    "source : sans trace, aucune écriture",
    untraced.result.status === "unavailable" && untraced.events.length === 0,
  );
}

// --- Suivi ----------------------------------------------------------------------

check(
  "suivi : échecs et blocages par défaut, valeurs invalides ignorées",
  JSON.stringify(parseMonitoringFilters({})) ===
    JSON.stringify({ view: "items", status: "attention", page: 1 }) &&
    JSON.stringify(parseMonitoringFilters({ view: "x", status: "x", page: "-1" })) ===
      JSON.stringify({ view: "items", status: "attention", page: 1 }) &&
    JSON.stringify(parseMonitoringFilters({ view: "logs", status: "failed", page: "2" })) ===
      JSON.stringify({ view: "logs", status: "failed", page: 2 }) &&
    parseMonitoringFilters({ view: "logs", status: "processed" }).status === "all",
);
check(
  "suivi : bloqué seulement après 15 minutes de traitement",
  isIngestStuck("processing", "2026-12-24T09:44:00Z", NOW) &&
    !isIngestStuck("processing", "2026-12-24T09:46:00Z", NOW) &&
    !isIngestStuck("failed", "2026-12-24T09:00:00Z", NOW),
);
check(
  "chemins : suivi filtré et changement de langue dans l'administration",
  adminMonitoringHref("fr", { view: "items", status: "attention", page: 1 }) ===
    "/fr/admin/monitoring" &&
    adminMonitoringHref("en", { view: "logs", status: "failed", page: 2 }) ===
      "/en/admin/monitoring?view=logs&status=failed&page=2" &&
    switchLocalePath("/fr/admin/sources/new", "en") === "/en/admin/sources/new" &&
    switchLocalePath("/en/admin/monitoring", "fr") === "/fr/admin/monitoring",
);

console.log(`${passed}/${passed + failed} contrôles réussis (administration, mocks uniquement)`);

if (failed > 0) {
  process.exitCode = 1;
}
