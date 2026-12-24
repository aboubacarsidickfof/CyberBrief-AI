import { isProtectedPath } from "../src/lib/auth/paths";
import { resolveContentLanguage } from "../src/lib/content/language";
import {
  adminArticlePath,
  adminListHref,
  adminMonitoringHref,
  adminUsersHref,
  switchLocalePath,
} from "../src/lib/content/paths";
import {
  allowedIntents,
  parseAdminFilters,
  parseReviewForm,
  toFormValues,
} from "../src/lib/validation/admin";
import { parseSourceForm, toSourceFormValues } from "../src/lib/validation/admin-sources";
import { parseCategoryForm, toCategoryFormValues } from "../src/lib/validation/admin-categories";
import { parseMonitoringFilters } from "../src/lib/validation/admin-monitoring";
import {
  parseTranslationForm,
  toTranslationFormValues,
} from "../src/lib/validation/admin-translations";
import { parseRoleForm, parseUserFilters } from "../src/lib/validation/admin-users";
import {
  saveCategory,
  type AdminCategoryRecord,
  type CategoryRepository,
} from "../src/server/admin/categories";
import type { AdminLogEntry } from "../src/server/admin/log";
import { saveSource, type SourceRepository } from "../src/server/admin/sources";
import { isIngestStuck } from "../src/server/automation/ingest";
import {
  reviewArticle,
  type ArticlePatch,
  type ReviewRepository,
} from "../src/server/admin/review";
import {
  computeSourceFingerprint,
  manageTranslation,
  type TranslationPatch,
  type TranslationRepository,
} from "../src/server/admin/translation";
import { changeUserRole, type UserRepository } from "../src/server/admin/users";
import type { ArticleRow, ArticleTranslationRow, SourceRow } from "../src/types/database";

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
  failAlerts: boolean;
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
    failAlerts: false,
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
      state.events.push("categories");
      return true;
    },
    async sendAlerts() {
      state.events.push("alerts");
      return !state.failAlerts;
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
  check("publier : journal écrit avant l'article", state.events.join().startsWith("log,update"));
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
  const { state, result } = await run(makeForm({ intent: "publish" }));
  check(
    "publication : alertes envoyées après les catégories",
    result.status === "ok" && state.events.join() === "log,update,categories,alerts",
  );
}

{
  const { state, result } = await run(makeForm({ intent: "publish" }), { failCategories: true });
  check(
    "catégories en échec : alertes en attente",
    result.status === "categories_failed" && !state.events.includes("alerts"),
  );
}

{
  const { state, result } = await run(makeForm({ intent: "publish" }), { failAlerts: true });
  check(
    "alertes en échec : article publié, échec signalé",
    result.status === "alerts_failed" && state.patches[0]?.status === "published",
  );
}

{
  const { state } = await run(makeForm({ intent: "save" }));
  check("brouillon enregistré : aucune alerte", !state.events.includes("alerts"));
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

// --- Utilisateurs ---------------------------------------------------------------

function formOf(values: Record<string, string | null>): FormData {
  const form = new FormData();

  for (const [key, value] of Object.entries(values)) {
    if (value !== null) {
      form.set(key, value);
    }
  }

  return form;
}

type Trace = { events: string[]; logs: AdminLogEntry[] };

function traceWriter({ events, logs }: Trace, failLog = false) {
  return {
    async insertLog(entry: AdminLogEntry) {
      if (failLog) {
        return null;
      }

      events.push("log");
      logs.push(entry);
      return logs.length;
    },
    async markLogFailed(_id: number, _entry: AdminLogEntry, outcome: string) {
      events.push(outcome);
    },
  };
}

{
  const USER_ID = "99999999-9999-4999-8999-999999999999";

  async function change(
    overrides: Record<string, string | null> = {},
    options: { update?: "conflict" | "error"; failLog?: boolean; actorId?: string } = {},
  ) {
    const trace: Trace = { events: [], logs: [] };
    const writes: unknown[] = [];
    const repository: UserRepository = {
      ...traceWriter(trace, options.failLog),
      async getUserRole(id) {
        return id === USER_ID
          ? { status: "ok", role: "free", version: VERSION }
          : { status: "not_found" };
      },
      async updateUserRole(...args) {
        trace.events.push("update");
        writes.push(args);
        return options.update ?? "updated";
      },
    };
    const parsed = parseRoleForm(
      formOf({ userId: USER_ID, version: VERSION, role: "pro", ...overrides }),
    );
    const result = parsed
      ? await changeUserRole(parsed, { repository, actorId: options.actorId ?? ADMIN_ID })
      : null;

    return { result, writes, ...trace };
  }

  const changed = await change();
  check(
    "utilisateur : rôle modifié, trace écrite avant avec l'ancien et le nouveau rôle",
    changed.result?.status === "ok" &&
      changed.events.join() === "log,update" &&
      changed.logs[0]?.action === "user.role" &&
      JSON.stringify(changed.logs[0].metadata) === JSON.stringify({ from: "free", to: "pro" }) &&
      JSON.stringify(changed.writes[0]) === JSON.stringify([USER_ID, VERSION, "pro", ADMIN_ID]),
  );
  const self = await change({}, { actorId: USER_ID });
  check(
    "utilisateur : un administrateur ne modifie jamais son propre rôle",
    self.result?.status === "self" && self.events.length === 0,
  );
  check(
    "utilisateur : rôle, version ou identifiant invalide refusé",
    (await change({ role: "visitor" })).result === null &&
      (await change({ role: null })).result === null &&
      (await change({ version: "hier" })).result === null &&
      (await change({ userId: "x" })).result === null,
  );
  const same = await change({ role: "free" });
  check(
    "utilisateur : rôle identique → aucune écriture",
    same.result?.status === "ok" && same.events.length === 0,
  );
  check(
    "utilisateur : version périmée, compte absent ou trace impossible → aucune écriture",
    (await change({ version: "2026-12-19T08:00:00+00:00" })).result?.status === "conflict" &&
      (await change({ userId: ARTICLE_ID })).result?.status === "not_found" &&
      (await change({}, { failLog: true })).events.length === 0,
  );
  check(
    "utilisateur : modification concurrente → trace annotée",
    (await change({}, { update: "conflict" })).events.join() === "log,update,conflict",
  );
  check(
    "utilisateurs : filtres tolérants et URL sans valeur par défaut",
    JSON.stringify(parseUserFilters({ q: "  Ana  ", role: "pro", page: "2" })) ===
      JSON.stringify({ q: "Ana", role: "pro", page: 2 }) &&
      JSON.stringify(parseUserFilters({ role: "visitor", page: "0" })) ===
        JSON.stringify({ page: 1 }) &&
      adminUsersHref("fr", { page: 1 }) === "/fr/admin/users" &&
      adminUsersHref("en", { q: "a b", role: "pro", page: 2 }) ===
        "/en/admin/users?q=a+b&role=pro&page=2",
  );
}

// --- Catégories -----------------------------------------------------------------

{
  const CATEGORY: AdminCategoryRecord = {
    id: CATEGORY_ID,
    slug: "cloud",
    sort_order: 5,
    is_active: true,
    updated_at: VERSION,
    texts: {
      fr: { name: "Cloud", description: "Sécurité du cloud" },
      en: { name: "Cloud", description: null },
    },
  };
  const values = toCategoryFormValues(CATEGORY);
  const create = (overrides: Record<string, string | null> = {}) =>
    formOf({ ...values, isActive: "on", ...overrides });
  const edit = (overrides: Record<string, string | null> = {}) =>
    create({ categoryId: CATEGORY_ID, version: VERSION, ...overrides });
  const errors = (form: FormData) => {
    const parsed = parseCategoryForm(form);
    return parsed.ok ? {} : parsed.fieldErrors;
  };

  async function save(
    form: FormData,
    options: { insert?: "slug_taken"; update?: "conflict"; failTexts?: boolean } = {},
  ) {
    const parsed = parseCategoryForm(form);

    if (!parsed.ok) {
      throw new Error("Formulaire de test invalide");
    }

    const trace: Trace = { events: [], logs: [] };
    const writes: unknown[] = [];
    const repository: CategoryRepository = {
      ...traceWriter(trace),
      async getCategory(id) {
        return id === CATEGORY_ID ? { status: "ok", category: CATEGORY } : { status: "not_found" };
      },
      async insertCategory(row) {
        trace.events.push("insert");
        writes.push(row);
        return options.insert ?? "created";
      },
      async updateCategory(_id, _version, patch) {
        trace.events.push("update");
        writes.push(patch);
        return options.update ?? "updated";
      },
      async saveTexts() {
        trace.events.push("texts");
        return !options.failTexts;
      },
    };
    const result = await saveCategory(parsed.request, {
      repository,
      actorId: ADMIN_ID,
      createId: () => CATEGORY_ID,
    });

    return { result, writes, ...trace };
  }

  check(
    "catégorie : noms FR et EN requis, ordre et identifiant contrôlés",
    JSON.stringify(
      errors(create({ slug: "Cloud Public", sort_order: "1.5", name_fr: " ", name_en: "" })),
    ) ===
      JSON.stringify({
        slug: "invalid",
        name_fr: "required",
        name_en: "required",
        sort_order: "invalid",
      }) &&
      errors(create({ sort_order: "40000" })).sort_order === "invalid" &&
      errors(create({ sort_order: "" })).sort_order === "invalid" &&
      errors(create({ description_fr: "a".repeat(601) })).description_fr === "too_long",
  );
  const created = await save(create({ description_en: "" }));
  check(
    "catégorie : création journalisée avant l'écriture",
    created.result.status === "ok" &&
      created.events.join() === "log,insert,texts" &&
      created.logs[0]?.action === "category.create" &&
      JSON.stringify(created.writes[0]) ===
        JSON.stringify({ id: CATEGORY_ID, slug: "cloud", sort_order: 5, is_active: true }),
  );
  check(
    "catégorie : identifiant déjà pris → trace annotée, textes non écrits",
    (await save(create(), { insert: "slug_taken" })).events.join() === "log,insert,conflict",
  );
  const updated = await save(edit({ slug: "autre", isActive: null, name_fr: "Nuage" }));
  check(
    "catégorie : identifiant jamais modifié, champs changés tracés",
    updated.result.status === "ok" &&
      JSON.stringify(updated.writes[0]) === JSON.stringify({ sort_order: 5, is_active: false }) &&
      JSON.stringify(updated.logs[0]?.metadata) ===
        JSON.stringify({ changed_fields: ["is_active", "name_fr"], is_active: false }),
  );
  check(
    "catégorie : version périmée → conflit sans écriture",
    (await save(edit({ version: "2026-12-19T08:00:00+00:00" }))).events.length === 0 &&
      (await save(edit(), { update: "conflict" })).events.join() === "log,update,conflict",
  );
  check(
    "catégorie : textes non enregistrés signalés",
    (await save(edit(), { failTexts: true })).result.status === "texts_failed",
  );
}

// --- Traductions ----------------------------------------------------------------

{
  const TRANSLATION: ArticleTranslationRow = {
    article_id: ARTICLE_ID,
    locale: "en",
    title: "Flaw in a router",
    summary: "Summary of the flaw.",
    technical_analysis: "Analysis.",
    deep_analysis: null,
    potential_impacts: ["Service outage"],
    affected_audiences: [],
    defensive_recommendations: ["Apply the fix"],
    glossary: [{ term: "Router", definition: "Network device" }],
    confirmed_facts: ["Version 1.2 is affected"],
    hypotheses: [],
    source_fingerprint: null,
    status: "pending_review",
    translated_by: ADMIN_ID,
    validated_by: null,
    validated_at: null,
    created_at: VERSION,
    updated_at: VERSION,
  };
  const FINGERPRINT = computeSourceFingerprint(ARTICLE);
  const REPUBLISHED: ArticleRow = {
    ...ARTICLE,
    status: "published",
    updated_at: "2027-01-01T00:00:00Z",
    glossary: [{ definition: "Équipement réseau | niveau 3", term: "Routeur" }],
  };
  const form = (overrides: Record<string, string | null> = {}) =>
    formOf({
      ...toTranslationFormValues(TRANSLATION),
      articleId: ARTICLE_ID,
      version: VERSION,
      sourceFingerprint: FINGERPRINT,
      intent: "save",
      ...overrides,
    });

  async function manage(
    formData: FormData,
    translation: ArticleTranslationRow | null = TRANSLATION,
    options: { save?: "conflict" } = {},
  ) {
    const parsed = parseTranslationForm(formData);

    if (!parsed.ok) {
      throw new Error("Formulaire de test invalide");
    }

    const trace: Trace = { events: [], logs: [] };
    const patches: TranslationPatch[] = [];
    const repository: TranslationRepository = {
      ...traceWriter(trace),
      async getTranslation() {
        return { status: "ok", translation };
      },
      async saveTranslation(_id, _version, patch) {
        trace.events.push("save");
        patches.push(patch);
        return options.save ?? "updated";
      },
    };
    const result = await manageTranslation(parsed.request, {
      repository,
      actorId: ADMIN_ID,
      now: () => NOW,
    });

    return { result, patch: patches[0], ...trace };
  }

  check(
    "traduction : l'empreinte suit le texte français, pas son statut ni l'ordre des clés",
    FINGERPRINT === computeSourceFingerprint(REPUBLISHED) &&
      FINGERPRINT !== computeSourceFingerprint({ ...ARTICLE, hypotheses: ["Nouvelle"] }),
  );

  const published = await manage(form({ intent: "publish", title: "Router flaw" }));
  check(
    "traduction : publication validée, journalisée et liée au français relu",
    published.result.status === "ok" &&
      published.events.join() === "log,save" &&
      published.logs[0]?.action === "translation.publish" &&
      published.logs[0].entity_id === ARTICLE_ID &&
      published.patch?.status === "published" &&
      published.patch.title === "Router flaw" &&
      published.patch.validated_by === ADMIN_ID &&
      published.patch.validated_at === NOW.toISOString() &&
      published.patch.source_fingerprint === FINGERPRINT,
  );
  const saved = await manage(form());
  check(
    "traduction : enregistrer un brouillon ne le publie pas",
    saved.result.status === "ok" &&
      saved.patch !== undefined &&
      !("status" in saved.patch) &&
      !("validated_by" in saved.patch),
  );
  const live: ArticleTranslationRow = { ...TRANSLATION, status: "published" };
  const removed = await manage(form({ intent: "unpublish", title: "" }), live);
  check(
    "traduction : dépublication sans toucher au texte",
    removed.result.status === "ok" &&
      JSON.stringify(removed.patch) ===
        JSON.stringify({ status: "pending_review", validated_by: null, validated_at: null }),
  );
  check(
    "traduction : transitions impossibles refusées",
    (await manage(form({ intent: "publish" }), live)).result.status === "invalid_transition" &&
      (await manage(form({ intent: "unpublish" }))).result.status === "invalid_transition",
  );
  check(
    "traduction : absente, périmée ou modifiée ailleurs → rien d'écrasé",
    (await manage(form(), null)).result.status === "not_found" &&
      (await manage(form({ version: "2026-12-19T08:00:00+00:00" }))).events.length === 0 &&
      (await manage(form(), TRANSLATION, { save: "conflict" })).events.join() ===
        "log,save,conflict",
  );
  const invalid = parseTranslationForm(form({ title: "", glossary: "Router" }));
  check(
    "traduction : champs contrôlés comme ceux de l'article",
    !invalid.ok &&
      invalid.fieldErrors.title === "required" &&
      invalid.fieldErrors.glossary === "invalid_line" &&
      !parseTranslationForm(form({ sourceFingerprint: "x" })).ok,
  );
}

console.log(`${passed}/${passed + failed} contrôles réussis (administration, mocks uniquement)`);

if (failed > 0) {
  process.exitCode = 1;
}
