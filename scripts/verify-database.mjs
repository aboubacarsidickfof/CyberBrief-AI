#!/usr/bin/env node
/**
 * CyberBrief AI — Vérification de la base et de la RLS (Phase 3)
 *
 * Exécute une matrice de tests contre un projet Supabase (hébergé ou local) :
 *   - création de comptes de test : free (A, B), pro, business, admin, ghost ;
 *   - contrôles pour CHACUNE des 24 tables avec clé publiable (anon),
 *     jetons utilisateur réels et clé secrète (service_role) ;
 *   - contraintes métier (validation humaine, validation des traductions,
 *     protection des articles premium, fonction record_article_view) ;
 *   - nettoyage complet des données de test (finally).
 *
 * Prérequis : `.env.local` renseigné (URL, clé publiable, clé secrète) ou les
 * mêmes variables d'environnement. Ne jamais committer de clé secrète.
 *
 * Usage : npm run verify:db
 */
import crypto from "node:crypto";
import fs from "node:fs";

import { createClient } from "@supabase/supabase-js";

// -----------------------------------------------------------------------------
// Configuration
// -----------------------------------------------------------------------------

function readEnv() {
  const fromFile = {};

  if (fs.existsSync(".env.local")) {
    for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
      if (match) {
        fromFile[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
      }
    }
  }

  const env = {};
  for (const key of [
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_SECRET_KEY",
  ]) {
    env[key] = (process.env[key] || fromFile[key] || "").trim();
    if (!env[key]) {
      throw new Error(`Variable manquante : ${key}`);
    }
  }

  env.NEXT_PUBLIC_SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, "");
  return env;
}

const env = readEnv();
const URL = env.NEXT_PUBLIC_SUPABASE_URL;
const PUBLISHABLE_KEY = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SECRET_KEY = env.SUPABASE_SECRET_KEY;

const service = createClient(URL, SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const authClient = createClient(URL, PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const runId = `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const prefix = `rls-${runId}`;
const PASSWORD = `Rls-${runId}-Pass!2345`;
const nowIso = new Date().toISOString();

// -----------------------------------------------------------------------------
// Infrastructure de test
// -----------------------------------------------------------------------------

const results = [];
let currentGroup = "général";

function group(name) {
  currentGroup = name;
  console.log(`\n▸ ${name}`);
}

function check(name, condition, detail = "") {
  const ok = Boolean(condition);
  results.push({ group: currentGroup, name, ok, detail });
  console.log(`${ok ? "  ✓" : "  ✗"} ${name}${ok || !detail ? "" : ` — ${detail}`}`);
  return ok;
}

function info(message) {
  console.log(`  · ${message}`);
}

/**
 * Requête PostgREST brute. Sans jeton utilisateur : clé publiable seule (anon).
 * `service: true` : clé secrète (service_role). `token` : JWT utilisateur.
 */
const READABLE_COLUMNS = {
  articles: "id,slug,title,status,is_premium",
  article_translations: "article_id,locale,title,status",
};

async function rest(method, path, options = {}) {
  const headers = {
    apikey: options.service ? SECRET_KEY : PUBLISHABLE_KEY,
  };

  if (options.service) {
    headers.Authorization = `Bearer ${SECRET_KEY}`;
  } else if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  if (options.prefer) {
    headers.Prefer = options.prefer;
  }

  if (options.headers) {
    Object.assign(headers, options.headers);
  }

  // `deep_analysis` n'est lisible par aucun client : la représentation d'une
  // écriture doit nommer ses colonnes, sinon PostgREST les demande toutes.
  const columns = READABLE_COLUMNS[path.split("?")[0]];
  if (options.prefer && !options.service && columns && !path.includes("select=")) {
    path += `${path.includes("?") ? "&" : "?"}select=${columns}`;
  }

  let body;
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  const response = await fetch(`${URL}/rest/v1/${path}`, {
    method,
    headers,
    body,
  });

  const raw = await response.text();
  let data = null;
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      data = raw;
    }
  }

  return {
    ok: response.ok,
    status: response.status,
    data,
    error: response.ok ? null : data,
    rows: Array.isArray(data) ? data : [],
  };
}

const representation = { prefer: "return=representation" };

function deniedWrite(res) {
  return !res.ok || res.rows.length === 0;
}

function deniedRead(res) {
  return res.status === 401 || res.status === 403;
}

function contains(rows, key, value) {
  return rows.some((row) => row[key] === value);
}

function errorText(res) {
  if (!res.error) {
    return `HTTP ${res.status}`;
  }
  if (typeof res.error === "string") {
    return res.error;
  }
  return `${res.error.code ?? res.status} ${res.error.message ?? ""}`.trim();
}

async function insertAsService(table, payload) {
  const { data, error } = await service.from(table).insert(payload).select().single();
  if (error) {
    throw new Error(`Insertion ${table} : ${error.message}`);
  }
  return data;
}

// -----------------------------------------------------------------------------
// Données de test et nettoyage
// -----------------------------------------------------------------------------

const users = {};
const tokens = {};
const cleanup = {
  users: [],
  articles: [],
  sources: [],
  vulnerabilities: [],
  ingestItems: [],
  categories: [],
  languages: [],
  cves: [],
};
const d = {};

async function createUser(key, displayName) {
  const email = `rls.${runId}.${key}@example.com`;
  const { data, error } = await service.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { display_name: displayName, locale: "fr" },
  });

  if (error || !data.user) {
    throw new Error(`Création utilisateur ${key} : ${error?.message}`);
  }

  users[key] = { id: data.user.id, email, displayName };
  cleanup.users.push(data.user.id);
  return data.user.id;
}

async function assignRole(key, role) {
  const { error } = await service.from("user_roles").update({ role }).eq("user_id", users[key].id);

  if (error) {
    throw new Error(`Attribution rôle ${role} à ${key} : ${error.message}`);
  }
}

async function signIn(key) {
  const { data, error } = await authClient.auth.signInWithPassword({
    email: users[key].email,
    password: PASSWORD,
  });

  if (error || !data.session) {
    throw new Error(`Connexion ${key} : ${error?.message}`);
  }

  tokens[key] = data.session.access_token;
}

async function setup() {
  group("Préparation : comptes et jeu de données");

  for (const [key, name] of [
    ["a", "RLS Alice"],
    ["b", "RLS Bob"],
    ["pro", "RLS Pro"],
    ["biz", "RLS Business"],
    ["admin", "RLS Admin"],
    ["ghost", "RLS Ghost"],
  ]) {
    await createUser(key, name);
  }

  await assignRole("pro", "pro");
  await assignRole("biz", "business");
  await assignRole("admin", "admin");

  for (const key of Object.keys(users)) {
    await signIn(key);
  }
  info(`5 rôles connectés + 1 compte fantôme créés (run ${runId})`);

  const { data: category, error: categoryError } = await service
    .from("categories")
    .select("id, slug")
    .eq("slug", "vulnerabilities")
    .single();
  if (categoryError || !category) {
    throw new Error("Catégorie de référence `vulnerabilities` introuvable");
  }
  d.category = category;

  const { data: otherCategory } = await service
    .from("categories")
    .select("id")
    .eq("slug", "ransomware-malware")
    .single();
  d.otherCategory = otherCategory;

  d.sourceActive = await insertAsService("sources", {
    name: `${prefix} source active`,
    slug: `${prefix}-src-active`,
    kind: "rss",
    url: `https://example.com/${prefix}/source`,
    feed_url: `https://example.com/${prefix}/feed.xml`,
    reliability: 4,
    is_active: true,
  });
  cleanup.sources.push(d.sourceActive.id);

  d.sourceInactive = await insertAsService("sources", {
    name: `${prefix} source inactive`,
    slug: `${prefix}-src-inactive`,
    kind: "rss",
    url: `https://example.com/${prefix}/source-off`,
    feed_url: `https://example.com/${prefix}/feed-off.xml`,
    is_active: false,
  });
  cleanup.sources.push(d.sourceInactive.id);

  const adminId = users.admin.id;
  d.adminId = adminId;

  const articleBase = {
    source_url: `https://example.com/${prefix}/article`,
    original_locale: "fr",
    original_title: `${prefix} titre original`,
    original_summary: `${prefix} résumé original`,
    title: `${prefix} titre`,
    summary: `${prefix} résumé`,
  };

  d.article = {};
  d.article.pubFree = await insertAsService("articles", {
    ...articleBase,
    slug: `${prefix}-pub-free`,
    status: "published",
    source_id: d.sourceActive.id,
    created_by: adminId,
    published_at: nowIso,
    validated_by: adminId,
    validated_at: nowIso,
  });
  d.article.pubPremium = await insertAsService("articles", {
    ...articleBase,
    slug: `${prefix}-pub-premium`,
    status: "published",
    is_premium: true,
    created_by: adminId,
    published_at: nowIso,
    validated_by: adminId,
    validated_at: nowIso,
  });
  d.article.draftA = await insertAsService("articles", {
    ...articleBase,
    slug: `${prefix}-draft-a`,
    status: "draft",
    created_by: users.a.id,
  });
  d.article.pendingA = await insertAsService("articles", {
    ...articleBase,
    slug: `${prefix}-pending-a`,
    status: "pending_review",
    created_by: users.a.id,
  });
  for (const article of Object.values(d.article)) {
    cleanup.articles.push(article.id);
  }

  await insertAsService("article_translations", {
    article_id: d.article.pubFree.id,
    locale: "fr",
    title: `${prefix} traduction FR`,
    summary: `${prefix} résumé FR`,
    status: "published",
    translated_by: adminId,
    validated_by: adminId,
    validated_at: nowIso,
  });
  await insertAsService("article_translations", {
    article_id: d.article.pubFree.id,
    locale: "en",
    title: `${prefix} traduction EN`,
    status: "draft",
  });
  await insertAsService("article_translations", {
    article_id: d.article.pubPremium.id,
    locale: "fr",
    title: `${prefix} traduction premium`,
    status: "published",
    translated_by: adminId,
    validated_by: adminId,
    validated_at: nowIso,
  });

  await insertAsService("article_categories", {
    article_id: d.article.pubFree.id,
    category_id: d.category.id,
  });
  await insertAsService("article_categories", {
    article_id: d.article.pubPremium.id,
    category_id: d.category.id,
  });

  d.cve = `CVE-2099-${crypto.randomInt(100000, 999999)}`;
  d.vulnerability = await insertAsService("vulnerabilities", {
    cve_id: d.cve,
    title: `${prefix} vulnérabilité de test`,
    description: "Description de test pour la matrice RLS.",
    cvss_score: 8.1,
    severity: "high",
    exploited_in_wild: true,
    published_at: nowIso,
  });
  cleanup.vulnerabilities.push(d.vulnerability.id);

  d.ingestItem = await insertAsService("ingest_items", {
    source_id: d.sourceActive.id,
    external_id: `${prefix}-ext`,
    canonical_url: `https://example.com/${prefix}/item`,
    url_hash: crypto.createHash("sha256").update(prefix).digest("hex"),
    title: `${prefix} élément ingéré`,
    status: "received",
  });
  cleanup.ingestItems.push(d.ingestItem.id);

  d.aiAnalysis = await insertAsService("ai_analyses", {
    article_id: d.article.pubFree.id,
    level: "quick_summary",
    status: "pending",
    prompt_version: "rls-test",
  });

  d.adminLog = await insertAsService("admin_logs", {
    actor_id: adminId,
    action: `${prefix}-action`,
    entity_type: "test",
    entity_id: runId,
    metadata: { runId },
  });

  d.automationLog = await insertAsService("automation_logs", {
    run_id: `${prefix}-run`,
    workflow_name: "rls-test",
    status: "success",
  });

  d.newsletter = await insertAsService("newsletter_subscribers", {
    email: `rls.${runId}.news@example.com`,
    locale: "fr",
    status: "pending",
  });

  await insertAsService("bookmarks", {
    user_id: users.a.id,
    article_id: d.article.pubFree.id,
  });
  await insertAsService("bookmarks", {
    user_id: users.b.id,
    article_id: d.article.pubFree.id,
  });
  await insertAsService("reading_history", {
    user_id: users.a.id,
    article_id: d.article.pubFree.id,
  });
  await insertAsService("reading_history", {
    user_id: users.b.id,
    article_id: d.article.pubFree.id,
  });
  d.alertA = await insertAsService("alerts", {
    user_id: users.a.id,
    name: `${prefix} alerte A`,
    frequency: "daily",
  });
  d.alertB = await insertAsService("alerts", {
    user_id: users.b.id,
    name: `${prefix} alerte B`,
    frequency: "daily",
  });
  d.notifA = await insertAsService("notifications", {
    user_id: users.a.id,
    type: "system",
    title: `${prefix} notification A`,
  });
  d.notifB = await insertAsService("notifications", {
    user_id: users.b.id,
    type: "system",
    title: `${prefix} notification B`,
  });
  await insertAsService("user_favorite_categories", {
    user_id: users.b.id,
    category_id: d.category.id,
  });

  await insertAsService("article_views", {
    article_id: d.article.pubFree.id,
    visitor_hash: "a".repeat(32),
  });

  info("Jeu de données créé (articles, traductions, sources, CVE, activité…)");
}

function logCleanupError(label, error) {
  if (error) {
    console.error(`  ! Nettoyage ${label} : ${error.message ?? error}`);
  }
}

async function cleanupAll() {
  group("Nettoyage des données de test");

  if (cleanup.articles.length) {
    const { error } = await service.from("articles").delete().in("id", cleanup.articles);
    logCleanupError("articles", error);
  }
  if (cleanup.vulnerabilities.length) {
    const { error } = await service
      .from("vulnerabilities")
      .delete()
      .in("id", cleanup.vulnerabilities);
    logCleanupError("vulnerabilities", error);
  }
  if (cleanup.ingestItems.length) {
    const { error } = await service.from("ingest_items").delete().in("id", cleanup.ingestItems);
    logCleanupError("ingest_items", error);
  }
  if (cleanup.sources.length) {
    const { error } = await service.from("sources").delete().in("id", cleanup.sources);
    logCleanupError("sources", error);
  }
  if (d.newsletter) {
    const { error } = await service
      .from("newsletter_subscribers")
      .delete()
      .eq("id", d.newsletter.id);
    logCleanupError("newsletter_subscribers", error);
  }
  {
    const { error } = await service.from("admin_logs").delete().like("action", `${prefix}%`);
    logCleanupError("admin_logs", error);
  }
  {
    const { error } = await service.from("automation_logs").delete().like("run_id", `${prefix}%`);
    logCleanupError("automation_logs", error);
  }
  if (cleanup.categories.length) {
    const { error } = await service.from("categories").delete().in("id", cleanup.categories);
    logCleanupError("categories", error);
  }
  if (cleanup.languages.length) {
    const { error } = await service.from("languages").delete().in("code", cleanup.languages);
    logCleanupError("languages", error);
  }

  for (const userId of cleanup.users) {
    const { error } = await service.auth.admin.deleteUser(userId);
    if (error && !/not found/i.test(error.message)) {
      logCleanupError(`utilisateur ${userId}`, error);
    }
  }

  info(`Nettoyage terminé (${cleanup.users.length} comptes de test supprimés)`);
}

// -----------------------------------------------------------------------------
// Matrice de tests
// -----------------------------------------------------------------------------

function testArticleVisibility(label, token, expectedKeys) {
  return async () => {
    const res = await rest("GET", "articles?select=id,slug", { token });
    const ids = new Set(Object.values(d.article).map((a) => a.id));
    const visible = res.rows.filter((row) => ids.has(row.id));
    const expected = expectedKeys.map((key) => d.article[key].id).sort();
    const got = visible.map((row) => row.id).sort();
    check(
      label,
      res.ok && JSON.stringify(got) === JSON.stringify(expected),
      res.ok
        ? `attendu ${expectedKeys.join(", ") || "aucun"}, obtenu ${got.length} ligne(s)`
        : errorText(res),
    );
  };
}

async function runTests() {
  // --- handle_new_user -----------------------------------------------------
  group("Déclencheur handle_new_user");
  const expectedRoles = {
    a: "free",
    b: "free",
    pro: "pro",
    biz: "business",
    admin: "admin",
    ghost: "free",
  };
  for (const [key, role] of Object.entries(expectedRoles)) {
    const id = users[key].id;
    const profile = await rest("GET", `profiles?select=id,display_name,locale&id=eq.${id}`, {
      service: true,
    });
    const prefs = await rest(
      "GET",
      `user_preferences?select=locale,email_notifications,alert_frequency&user_id=eq.${id}`,
      { service: true },
    );
    const sub = await rest("GET", `subscriptions?select=plan,status&user_id=eq.${id}`, {
      service: true,
    });
    check(
      `[${key}] profil, rôle ${role}, préférences et abonnement free/active créés`,
      profile.rows[0]?.display_name === users[key].displayName &&
        profile.rows[0]?.locale === "fr" &&
        prefs.rows[0]?.locale === "fr" &&
        prefs.rows[0]?.email_notifications === false &&
        prefs.rows[0]?.alert_frequency === "weekly" &&
        sub.rows[0]?.plan === "free" &&
        sub.rows[0]?.status === "active",
      JSON.stringify({ profile: profile.rows[0], prefs: prefs.rows[0], sub: sub.rows[0] }),
    );
  }

  // --- Fonctions d'autorisation --------------------------------------------
  group("Fonctions is_admin() et has_role()");
  {
    const adminCall = await rest("POST", "rpc/is_admin", { token: tokens.admin, body: {} });
    const freeCall = await rest("POST", "rpc/is_admin", { token: tokens.a, body: {} });
    const anonCall = await rest("POST", "rpc/is_admin", { body: {} });
    check("is_admin() = true pour admin", adminCall.data === true, errorText(adminCall));
    check("is_admin() = false pour free", freeCall.data === false, errorText(freeCall));
    check("is_admin() refusé à anon", !anonCall.ok, `HTTP ${anonCall.status}`);

    const roleArgs = { required_roles: ["pro", "business", "admin"] };
    const proCall = await rest("POST", "rpc/has_role", { token: tokens.pro, body: roleArgs });
    const bizCall = await rest("POST", "rpc/has_role", { token: tokens.biz, body: roleArgs });
    const adminRoleCall = await rest("POST", "rpc/has_role", {
      token: tokens.admin,
      body: roleArgs,
    });
    const freeRoleCall = await rest("POST", "rpc/has_role", { token: tokens.a, body: roleArgs });
    check("has_role(premium) = true pour pro", proCall.data === true, errorText(proCall));
    check("has_role(premium) = true pour business", bizCall.data === true, errorText(bizCall));
    check(
      "has_role(premium) = true pour admin",
      adminRoleCall.data === true,
      errorText(adminRoleCall),
    );
    check(
      "has_role(premium) = false pour free",
      freeRoleCall.data === false,
      errorText(freeRoleCall),
    );
  }

  // --- languages -----------------------------------------------------------
  group("Table languages");
  {
    const langAnon = await rest("GET", "languages?select=code,is_active");
    check(
      "anon ne lit que les langues actives (fr, en)",
      langAnon.ok &&
        contains(langAnon.rows, "code", "fr") &&
        contains(langAnon.rows, "code", "en") &&
        langAnon.rows.every((row) => row.is_active === true),
      errorText(langAnon),
    );

    let code = "zz";
    for (const candidate of ["zz", "zy", "zx", "zw", "zv", "zu", "zt"]) {
      const existing = await rest("GET", `languages?select=code&code=eq.${candidate}`, {
        service: true,
      });
      if (existing.rows.length === 0) {
        code = candidate;
        break;
      }
    }

    const created = await rest("POST", "languages", {
      token: tokens.admin,
      ...representation,
      body: {
        code,
        english_name: "Test language",
        native_name: "Langue test",
        is_active: false,
        is_default: false,
        sort_order: 999,
      },
    });
    if (created.ok && created.rows[0]) {
      cleanup.languages.push(code);
    }
    check(
      "admin peut créer une langue inactive",
      created.ok && created.rows[0]?.code === code,
      errorText(created),
    );

    const anonAfter = await rest("GET", "languages?select=code");
    const aAfter = await rest("GET", "languages?select=code", { token: tokens.a });
    const adminAfter = await rest("GET", "languages?select=code", { token: tokens.admin });
    check("la langue inactive reste invisible pour anon", !contains(anonAfter.rows, "code", code));
    check("la langue inactive reste invisible pour un free", !contains(aAfter.rows, "code", code));
    check("l'admin voit la langue inactive", contains(adminAfter.rows, "code", code));

    const freeInsert = await rest("POST", "languages", {
      token: tokens.a,
      ...representation,
      body: {
        code: "zx",
        english_name: "Forbidden",
        native_name: "Interdit",
        is_active: true,
      },
    });
    check("un free ne peut pas créer de langue", !freeInsert.ok, errorText(freeInsert));

    const freeUpdate = await rest("PATCH", `languages?code=eq.${code}`, {
      token: tokens.a,
      ...representation,
      body: { english_name: "Hacked" },
    });
    check(
      "un free ne peut pas modifier une langue",
      deniedWrite(freeUpdate),
      errorText(freeUpdate),
    );

    const freeDelete = await rest("DELETE", `languages?code=eq.${code}`, {
      token: tokens.a,
      ...representation,
    });
    check(
      "un free ne peut pas supprimer une langue",
      deniedWrite(freeDelete),
      errorText(freeDelete),
    );

    const adminDelete = await rest("DELETE", `languages?code=eq.${code}`, {
      token: tokens.admin,
      ...representation,
    });
    if (adminDelete.ok && adminDelete.rows.length === 1) {
      cleanup.languages = cleanup.languages.filter((item) => item !== code);
    }
    check(
      "admin peut supprimer une langue",
      adminDelete.ok && adminDelete.rows.length === 1,
      errorText(adminDelete),
    );
  }

  // --- categories + category_translations ----------------------------------
  group("Tables categories et category_translations");
  {
    const baseAnon = await rest("GET", "categories?select=slug,is_active");
    check(
      "anon lit les 12 catégories actives",
      baseAnon.ok &&
        contains(baseAnon.rows, "slug", "vulnerabilities") &&
        baseAnon.rows.every((row) => row.is_active === true) &&
        baseAnon.rows.length >= 12,
      errorText(baseAnon),
    );

    const baseTrAnon = await rest("GET", "category_translations?select=category_id,locale");
    check(
      "anon lit les traductions des catégories actives (≥ 24)",
      baseTrAnon.ok && baseTrAnon.rows.length >= 24,
      errorText(baseTrAnon),
    );

    const created = await rest("POST", "categories", {
      token: tokens.admin,
      ...representation,
      body: { slug: `${prefix}-cat`, icon: "Bug", sort_order: 999, is_active: false },
    });
    const categoryId = created.rows[0]?.id;
    if (categoryId) {
      cleanup.categories.push(categoryId);
    }
    check(
      "admin peut créer une catégorie inactive",
      created.ok && Boolean(categoryId),
      errorText(created),
    );

    const anonAfter = await rest("GET", "categories?select=id,slug");
    const freeAfter = await rest("GET", "categories?select=id,slug", { token: tokens.a });
    const adminAfter = await rest("GET", "categories?select=id,slug,is_active", {
      token: tokens.admin,
    });
    check("catégorie inactive invisible pour anon", !contains(anonAfter.rows, "id", categoryId));
    check("catégorie inactive invisible pour un free", !contains(freeAfter.rows, "id", categoryId));
    check(
      "admin voit la catégorie inactive",
      contains(adminAfter.rows, "id", categoryId) &&
        adminAfter.rows.find((row) => row.id === categoryId)?.is_active === false,
    );

    const freeInsert = await rest("POST", "categories", {
      token: tokens.a,
      ...representation,
      body: { slug: `${prefix}-forbidden-cat` },
    });
    check("un free ne peut pas créer de catégorie", !freeInsert.ok, errorText(freeInsert));

    const freeUpdate = await rest("PATCH", `categories?id=eq.${categoryId}`, {
      token: tokens.a,
      ...representation,
      body: { slug: `${prefix}-hacked` },
    });
    check(
      "un free ne peut pas modifier une catégorie",
      deniedWrite(freeUpdate),
      errorText(freeUpdate),
    );

    const adminUpdate = await rest("PATCH", `categories?id=eq.${categoryId}`, {
      token: tokens.admin,
      ...representation,
      body: { sort_order: 998 },
    });
    check(
      "admin peut modifier une catégorie",
      adminUpdate.ok && adminUpdate.rows.length === 1,
      errorText(adminUpdate),
    );

    const trAdmin = await rest("POST", "category_translations", {
      token: tokens.admin,
      ...representation,
      body: {
        category_id: categoryId,
        locale: "fr",
        name: "Catégorie de test RLS",
        description: "Traduction rattachée à une catégorie inactive.",
      },
    });
    check("admin peut créer une traduction de catégorie", trAdmin.ok, errorText(trAdmin));

    const trAnon = await rest(
      "GET",
      `category_translations?select=category_id&category_id=eq.${categoryId}`,
    );
    const trFree = await rest(
      "GET",
      `category_translations?select=category_id&category_id=eq.${categoryId}`,
      { token: tokens.a },
    );
    const trAdminRead = await rest(
      "GET",
      `category_translations?select=category_id&category_id=eq.${categoryId}`,
      { token: tokens.admin },
    );
    check("traduction d'une catégorie inactive invisible pour anon", trAnon.rows.length === 0);
    check("traduction d'une catégorie inactive invisible pour un free", trFree.rows.length === 0);
    check("admin voit la traduction de la catégorie inactive", trAdminRead.rows.length === 1);

    const trFreeInsert = await rest("POST", "category_translations", {
      token: tokens.a,
      ...representation,
      body: { category_id: d.category.id, locale: "fr", name: "Interdit" },
    });
    check(
      "un free ne peut pas créer de traduction de catégorie",
      !trFreeInsert.ok,
      errorText(trFreeInsert),
    );

    const trFreeUpdate = await rest(
      "PATCH",
      `category_translations?category_id=eq.${categoryId}&locale=eq.fr`,
      { token: tokens.a, ...representation, body: { name: "Hacked" } },
    );
    check(
      "un free ne peut pas modifier une traduction de catégorie",
      deniedWrite(trFreeUpdate),
      errorText(trFreeUpdate),
    );

    const trFreeDelete = await rest(
      "DELETE",
      `category_translations?category_id=eq.${categoryId}&locale=eq.fr`,
      { token: tokens.a, ...representation },
    );
    check(
      "un free ne peut pas supprimer une traduction de catégorie",
      deniedWrite(trFreeDelete),
      errorText(trFreeDelete),
    );

    await rest("DELETE", `category_translations?category_id=eq.${categoryId}&locale=eq.fr`, {
      token: tokens.admin,
      ...representation,
    });
    const adminDelete = await rest("DELETE", `categories?id=eq.${categoryId}`, {
      token: tokens.admin,
      ...representation,
    });
    if (adminDelete.ok && adminDelete.rows.length === 1) {
      cleanup.categories = cleanup.categories.filter((item) => item !== categoryId);
    }
    check(
      "admin peut supprimer une catégorie",
      adminDelete.ok && adminDelete.rows.length === 1,
      errorText(adminDelete),
    );
  }

  // --- profiles ------------------------------------------------------------
  group("Table profiles");
  {
    const anon = await rest("GET", "profiles?select=id");
    check("anon n'a aucun accès à profiles", deniedRead(anon), `HTTP ${anon.status}`);

    for (const key of ["a", "b", "pro", "biz"]) {
      const res = await rest("GET", "profiles?select=id", { token: tokens[key] });
      check(
        `[${key}] ne lit que son propre profil`,
        res.ok &&
          res.rows.length === 1 &&
          res.rows[0].id === users[key].id &&
          !contains(res.rows, "id", users[key === "a" ? "b" : "a"].id),
        errorText(res),
      );
    }

    const adminAll = await rest("GET", "profiles?select=id", { token: tokens.admin });
    check(
      "admin lit tous les profils de test",
      adminAll.ok && Object.values(users).every((u) => contains(adminAll.rows, "id", u.id)),
      errorText(adminAll),
    );

    const ownUpdate = await rest("PATCH", `profiles?id=eq.${users.a.id}`, {
      token: tokens.a,
      ...representation,
      body: { display_name: `${prefix} Alice modifiée` },
    });
    check(
      "un utilisateur peut modifier son propre profil",
      ownUpdate.ok &&
        ownUpdate.rows.length === 1 &&
        ownUpdate.rows[0].display_name === `${prefix} Alice modifiée`,
    );

    const otherUpdate = await rest("PATCH", `profiles?id=eq.${users.b.id}`, {
      token: tokens.a,
      ...representation,
      body: { display_name: "Hacked" },
    });
    check(
      "un utilisateur ne peut pas modifier le profil d'un autre",
      deniedWrite(otherUpdate),
      errorText(otherUpdate),
    );
    const bProfile = await rest("GET", `profiles?select=display_name&id=eq.${users.b.id}`, {
      service: true,
    });
    check("profil de B inchangé", bProfile.rows[0]?.display_name === users.b.displayName);

    const adminUpdate = await rest("PATCH", `profiles?id=eq.${users.b.id}`, {
      token: tokens.admin,
      ...representation,
      body: { display_name: `${prefix} Bob par admin` },
    });
    check(
      "admin peut modifier le profil d'un autre",
      adminUpdate.ok && adminUpdate.rows.length === 1,
      errorText(adminUpdate),
    );

    const freeInsert = await rest("POST", "profiles", {
      token: tokens.a,
      ...representation,
      body: { id: crypto.randomUUID(), locale: "fr" },
    });
    check("un free ne peut pas insérer de profil", !freeInsert.ok, errorText(freeInsert));

    const freeDelete = await rest("DELETE", `profiles?id=eq.${users.b.id}`, {
      token: tokens.a,
      ...representation,
    });
    check(
      "un free ne peut pas supprimer de profil",
      deniedWrite(freeDelete),
      errorText(freeDelete),
    );
  }

  // --- user_roles ----------------------------------------------------------
  group("Table user_roles");
  {
    const anon = await rest("GET", "user_roles?select=user_id,role");
    check("anon n'a aucun accès à user_roles", deniedRead(anon), `HTTP ${anon.status}`);

    for (const key of ["a", "b", "pro", "biz"]) {
      const res = await rest("GET", "user_roles?select=user_id,role", { token: tokens[key] });
      check(
        `[${key}] ne lit que sa propre ligne de rôle`,
        res.ok && res.rows.length === 1 && res.rows[0].user_id === users[key].id,
        errorText(res),
      );
    }

    const adminAll = await rest("GET", "user_roles?select=user_id,role", {
      token: tokens.admin,
    });
    check(
      "admin lit tous les rôles",
      adminAll.ok && Object.values(users).every((u) => contains(adminAll.rows, "user_id", u.id)),
      errorText(adminAll),
    );

    const selfEscalate = await rest("PATCH", `user_roles?user_id=eq.${users.a.id}`, {
      token: tokens.a,
      ...representation,
      body: { role: "admin" },
    });
    check(
      "un free ne peut pas s'attribuer le rôle admin",
      deniedWrite(selfEscalate),
      errorText(selfEscalate),
    );
    const roleA = await rest("GET", `user_roles?select=role&user_id=eq.${users.a.id}`, {
      service: true,
    });
    check("rôle de A inchangé (free)", roleA.rows[0]?.role === "free");

    const selfDelete = await rest("DELETE", `user_roles?user_id=eq.${users.a.id}`, {
      token: tokens.a,
      ...representation,
    });
    check("un free ne peut pas supprimer son rôle", deniedWrite(selfDelete), errorText(selfDelete));

    // Ligne de rôle du compte fantôme retirée par le service pour tester INSERT.
    await service.from("user_roles").delete().eq("user_id", users.ghost.id);
    const freeInsert = await rest("POST", "user_roles", {
      token: tokens.a,
      ...representation,
      body: { user_id: users.ghost.id, role: "free" },
    });
    check("un free ne peut pas insérer de rôle", !freeInsert.ok, errorText(freeInsert));

    const ghostRole = await rest("GET", `user_roles?select=user_id&user_id=eq.${users.ghost.id}`, {
      service: true,
    });
    check("aucune ligne de rôle créée par le free", ghostRole.rows.length === 0);

    const adminInsert = await rest("POST", "user_roles", {
      token: tokens.admin,
      ...representation,
      body: { user_id: users.ghost.id, role: "free" },
    });
    check(
      "admin peut insérer un rôle",
      adminInsert.ok && adminInsert.rows.length === 1,
      errorText(adminInsert),
    );

    const adminUpdate = await rest("PATCH", `user_roles?user_id=eq.${users.ghost.id}`, {
      token: tokens.admin,
      ...representation,
      body: { role: "pro" },
    });
    check(
      "admin peut modifier un rôle",
      adminUpdate.ok && adminUpdate.rows[0]?.role === "pro",
      errorText(adminUpdate),
    );
  }

  // --- user_preferences ----------------------------------------------------
  group("Table user_preferences");
  {
    const anon = await rest("GET", "user_preferences?select=user_id");
    check("anon n'a aucun accès à user_preferences", deniedRead(anon), `HTTP ${anon.status}`);

    for (const key of ["a", "b"]) {
      const res = await rest("GET", "user_preferences?select=user_id,email_notifications", {
        token: tokens[key],
      });
      check(
        `[${key}] ne lit que ses propres préférences`,
        res.ok && res.rows.length === 1 && res.rows[0].user_id === users[key].id,
        errorText(res),
      );
    }

    const adminAll = await rest("GET", "user_preferences?select=user_id", {
      token: tokens.admin,
    });
    check(
      "admin lit toutes les préférences",
      adminAll.ok && Object.values(users).every((u) => contains(adminAll.rows, "user_id", u.id)),
      errorText(adminAll),
    );

    const ownUpdate = await rest("PATCH", `user_preferences?user_id=eq.${users.a.id}`, {
      token: tokens.a,
      ...representation,
      body: { email_notifications: false },
    });
    check(
      "un utilisateur peut modifier ses préférences",
      ownUpdate.ok && ownUpdate.rows[0]?.email_notifications === false,
      errorText(ownUpdate),
    );

    const otherUpdate = await rest("PATCH", `user_preferences?user_id=eq.${users.b.id}`, {
      token: tokens.a,
      ...representation,
      body: { email_notifications: false },
    });
    check(
      "un utilisateur ne peut pas modifier les préférences d'un autre",
      deniedWrite(otherUpdate),
      errorText(otherUpdate),
    );
    const prefsB = await rest(
      "GET",
      `user_preferences?select=email_notifications&user_id=eq.${users.b.id}`,
      { service: true },
    );
    check("préférences de B inchangées", prefsB.rows[0]?.email_notifications === true);

    // Insertion pour autrui : préférences de ghost supprimées par le service.
    await service.from("user_preferences").delete().eq("user_id", users.ghost.id);
    const insertOther = await rest("POST", "user_preferences", {
      token: tokens.a,
      ...representation,
      body: { user_id: users.ghost.id, locale: "fr" },
    });
    check(
      "un free ne peut pas créer de préférences pour autrui",
      !insertOther.ok,
      errorText(insertOther),
    );

    const deleteOwn = await rest("DELETE", `user_preferences?user_id=eq.${users.a.id}`, {
      token: tokens.a,
      ...representation,
    });
    check(
      "un utilisateur peut supprimer ses préférences",
      deleteOwn.ok && deleteOwn.rows.length === 1,
      errorText(deleteOwn),
    );

    const insertOwn = await rest("POST", "user_preferences", {
      token: tokens.a,
      ...representation,
      body: { user_id: users.a.id, locale: "fr" },
    });
    check(
      "un utilisateur peut recréer ses préférences",
      insertOwn.ok && insertOwn.rows.length === 1,
      errorText(insertOwn),
    );
  }

  // --- user_favorite_categories --------------------------------------------
  group("Table user_favorite_categories");
  {
    const anon = await rest("GET", "user_favorite_categories?select=user_id,category_id");
    check(
      "anon n'a aucun accès à user_favorite_categories",
      deniedRead(anon),
      `HTTP ${anon.status}`,
    );

    const aRows = await rest("GET", "user_favorite_categories?select=user_id,category_id", {
      token: tokens.a,
    });
    const bRows = await rest("GET", "user_favorite_categories?select=user_id,category_id", {
      token: tokens.b,
    });
    check(
      "A ne voit que ses favoris (aucun pour l'instant)",
      aRows.ok && aRows.rows.length === 0,
      errorText(aRows),
    );
    check(
      "B ne voit que son favori",
      bRows.ok &&
        bRows.rows.length === 1 &&
        bRows.rows[0].user_id === users.b.id &&
        bRows.rows[0].category_id === d.category.id,
      errorText(bRows),
    );

    const adminAll = await rest("GET", "user_favorite_categories?select=user_id,category_id", {
      token: tokens.admin,
    });
    check(
      "admin ne lit pas les catégories suivies des autres",
      adminAll.ok && !contains(adminAll.rows, "user_id", users.b.id),
      errorText(adminAll),
    );

    const ownInsert = await rest("POST", "user_favorite_categories", {
      token: tokens.a,
      ...representation,
      body: { user_id: users.a.id, category_id: d.category.id },
    });
    check(
      "A peut ajouter un favori",
      ownInsert.ok && ownInsert.rows.length === 1,
      errorText(ownInsert),
    );

    const otherInsert = await rest("POST", "user_favorite_categories", {
      token: tokens.a,
      ...representation,
      body: { user_id: users.b.id, category_id: d.otherCategory.id },
    });
    check("A ne peut pas ajouter un favori à B", !otherInsert.ok, errorText(otherInsert));

    const deleteOther = await rest(
      "DELETE",
      `user_favorite_categories?user_id=eq.${users.b.id}&category_id=eq.${d.category.id}`,
      { token: tokens.a, ...representation },
    );
    check(
      "A ne peut pas supprimer le favori de B",
      deniedWrite(deleteOther),
      errorText(deleteOther),
    );
    const favoriteB = await rest(
      "GET",
      `user_favorite_categories?select=user_id&user_id=eq.${users.b.id}`,
      { service: true },
    );
    check("favori de B toujours présent", favoriteB.rows.length === 1);

    const deleteOwn = await rest(
      "DELETE",
      `user_favorite_categories?user_id=eq.${users.a.id}&category_id=eq.${d.category.id}`,
      { token: tokens.a, ...representation },
    );
    check(
      "A peut supprimer son propre favori",
      deleteOwn.ok && deleteOwn.rows.length === 1,
      errorText(deleteOwn),
    );
  }

  // --- subscriptions -------------------------------------------------------
  group("Table subscriptions");
  {
    const anon = await rest("GET", "subscriptions?select=user_id,plan,status");
    check("anon n'a aucun accès à subscriptions", deniedRead(anon), `HTTP ${anon.status}`);

    for (const key of ["a", "b"]) {
      const res = await rest("GET", "subscriptions?select=user_id,plan,status", {
        token: tokens[key],
      });
      check(
        `[${key}] ne lit que son propre abonnement`,
        res.ok && res.rows.length === 1 && res.rows[0].user_id === users[key].id,
        errorText(res),
      );
    }

    const adminAll = await rest("GET", "subscriptions?select=user_id", {
      token: tokens.admin,
    });
    check(
      "admin lit tous les abonnements",
      adminAll.ok && Object.values(users).every((u) => contains(adminAll.rows, "user_id", u.id)),
      errorText(adminAll),
    );

    const ownUpdate = await rest("PATCH", `subscriptions?user_id=eq.${users.a.id}`, {
      token: tokens.a,
      ...representation,
      body: { plan: "pro" },
    });
    check(
      "un free ne peut pas passer son abonnement en pro",
      deniedWrite(ownUpdate),
      errorText(ownUpdate),
    );
    const subA = await rest("GET", `subscriptions?select=plan,status&user_id=eq.${users.a.id}`, {
      service: true,
    });
    check(
      "abonnement de A inchangé (free/active)",
      subA.rows[0]?.plan === "free" && subA.rows[0]?.status === "active",
    );

    const freeInsert = await rest("POST", "subscriptions", {
      token: tokens.a,
      ...representation,
      body: { user_id: users.ghost.id, plan: "pro" },
    });
    check("un free ne peut pas créer d'abonnement", !freeInsert.ok, errorText(freeInsert));

    const freeDelete = await rest("DELETE", `subscriptions?user_id=eq.${users.a.id}`, {
      token: tokens.a,
      ...representation,
    });
    check(
      "un free ne peut pas supprimer son abonnement",
      deniedWrite(freeDelete),
      errorText(freeDelete),
    );
    const subB = await rest("GET", `subscriptions?select=plan&user_id=eq.${users.ghost.id}`, {
      service: true,
    });
    check("abonnement de ghost inchangé (free)", subB.rows[0]?.plan === "free");
  }

  // --- sources -------------------------------------------------------------
  group("Table sources");
  {
    const safeColumns = "id,name,slug,kind,url,reliability,is_active,created_at,updated_at";
    const anon = await rest("GET", `sources?select=${safeColumns}`);
    check(
      "anon lit les sources actives (colonnes non sensibles uniquement)",
      anon.ok &&
        contains(anon.rows, "id", d.sourceActive.id) &&
        !contains(anon.rows, "id", d.sourceInactive.id),
      errorText(anon),
    );
    check(
      "la source active expose ses colonnes publiques",
      anon.rows.find((row) => row.id === d.sourceActive.id)?.name === d.sourceActive.name,
    );

    const freeRead = await rest("GET", `sources?select=${safeColumns}`, {
      token: tokens.a,
    });
    check(
      "un free ne voit pas la source inactive",
      freeRead.ok &&
        contains(freeRead.rows, "id", d.sourceActive.id) &&
        !contains(freeRead.rows, "id", d.sourceInactive.id),
      errorText(freeRead),
    );

    const adminRead = await rest("GET", "sources?select=id,name,is_active", {
      token: tokens.admin,
    });
    check(
      "admin voit aussi la source inactive",
      adminRead.ok &&
        contains(adminRead.rows, "id", d.sourceActive.id) &&
        contains(adminRead.rows, "id", d.sourceInactive.id),
      errorText(adminRead),
    );

    const anonFeed = await rest("GET", "sources?select=feed_url");
    check("anon ne peut pas lire feed_url", !anonFeed.ok, errorText(anonFeed));
    const freeFeed = await rest("GET", "sources?select=feed_url", { token: tokens.a });
    check("un free ne peut pas lire feed_url", !freeFeed.ok, errorText(freeFeed));

    const freeInsert = await rest("POST", "sources", {
      token: tokens.a,
      ...representation,
      body: {
        name: `${prefix} interdite`,
        slug: `${prefix}-forbidden-src`,
        kind: "rss",
        url: "https://example.com/forbidden",
      },
    });
    check("un free ne peut pas créer de source", !freeInsert.ok, errorText(freeInsert));

    const freeUpdate = await rest("PATCH", `sources?id=eq.${d.sourceActive.id}`, {
      token: tokens.a,
      ...representation,
      body: { name: "Hacked" },
    });
    check(
      "un free ne peut pas modifier une source",
      deniedWrite(freeUpdate),
      errorText(freeUpdate),
    );
    const srcCheck = await rest("GET", `sources?select=name&id=eq.${d.sourceActive.id}`, {
      service: true,
    });
    check("source active inchangée", srcCheck.rows[0]?.name === d.sourceActive.name);

    const freeDelete = await rest("DELETE", `sources?id=eq.${d.sourceActive.id}`, {
      token: tokens.a,
      ...representation,
    });
    check(
      "un free ne peut pas supprimer une source",
      deniedWrite(freeDelete),
      errorText(freeDelete),
    );

    // `sources` n'accorde que les colonnes non sensibles en SELECT : on
    // restreint aussi la projection des réponses (pas de feed_url retournée).
    const adminCreate = await rest("POST", "sources?select=id,name,slug", {
      token: tokens.admin,
      ...representation,
      body: {
        name: `${prefix} source admin`,
        slug: `${prefix}-src-admin`,
        kind: "rss",
        url: `https://example.com/${prefix}/admin-source`,
        feed_url: `https://example.com/${prefix}/admin-feed.xml`,
        is_active: true,
      },
    });
    const adminSourceId = adminCreate.rows[0]?.id;
    if (adminSourceId) {
      cleanup.sources.push(adminSourceId);
    }
    check(
      "admin peut créer une source",
      adminCreate.ok && Boolean(adminSourceId),
      errorText(adminCreate),
    );

    const adminUpdate = await rest("PATCH", `sources?id=eq.${adminSourceId}&select=id,name`, {
      token: tokens.admin,
      ...representation,
      body: { name: `${prefix} source admin modifiée` },
    });
    check(
      "admin peut modifier une source",
      adminUpdate.ok && adminUpdate.rows[0]?.name === `${prefix} source admin modifiée`,
      errorText(adminUpdate),
    );

    const adminDelete = await rest("DELETE", `sources?id=eq.${adminSourceId}&select=id`, {
      token: tokens.admin,
      ...representation,
    });
    if (adminDelete.ok && adminDelete.rows.length === 1) {
      cleanup.sources = cleanup.sources.filter((id) => id !== adminSourceId);
    }
    check(
      "admin peut supprimer une source",
      adminDelete.ok && adminDelete.rows.length === 1,
      errorText(adminDelete),
    );
  }

  // --- articles ------------------------------------------------------------
  group("Table articles");
  {
    await testArticleVisibility("anon ne voit que l'article publié gratuit", undefined, [
      "pubFree",
    ])();
    await testArticleVisibility(
      "A (free, auteur) voit son brouillon + en attente + publié gratuit",
      tokens.a,
      ["pubFree", "draftA", "pendingA"],
    )();
    await testArticleVisibility("B (free) ne voit que le publié gratuit", tokens.b, ["pubFree"])();
    await testArticleVisibility("pro voit publié gratuit + premium", tokens.pro, [
      "pubFree",
      "pubPremium",
    ])();
    await testArticleVisibility("business voit publié gratuit + premium", tokens.biz, [
      "pubFree",
      "pubPremium",
    ])();
    await testArticleVisibility("admin voit tous les articles", tokens.admin, [
      "pubFree",
      "pubPremium",
      "draftA",
      "pendingA",
    ])();

    const freeInsert = await rest("POST", "articles", {
      token: tokens.a,
      ...representation,
      body: {
        slug: `${prefix}-forbidden-article`,
        source_url: "https://example.com/forbidden",
        original_locale: "fr",
        original_title: "Interdit",
        title: "Interdit",
      },
    });
    check("un free ne peut pas créer d'article", !freeInsert.ok, errorText(freeInsert));

    const freeUpdate = await rest("PATCH", `articles?id=eq.${d.article.pubFree.id}`, {
      token: tokens.a,
      ...representation,
      body: { title: "Titre modifié par free" },
    });
    check(
      "un free ne peut pas modifier un article",
      deniedWrite(freeUpdate),
      errorText(freeUpdate),
    );
    const titleCheck = await rest("GET", `articles?select=title&id=eq.${d.article.pubFree.id}`, {
      service: true,
    });
    check("titre de l'article inchangé", titleCheck.rows[0]?.title === d.article.pubFree.title);

    const freeDelete = await rest("DELETE", `articles?id=eq.${d.article.draftA.id}`, {
      token: tokens.a,
      ...representation,
    });
    check(
      "un free ne peut pas supprimer son brouillon",
      deniedWrite(freeDelete),
      errorText(freeDelete),
    );

    const invalidPublished = await rest("POST", "articles", {
      token: tokens.admin,
      ...representation,
      body: {
        slug: `${prefix}-invalid-published`,
        source_url: "https://example.com/invalid",
        original_locale: "fr",
        original_title: "Sans validation",
        title: "Sans validation",
        status: "published",
      },
    });
    check(
      "contrainte : un article publié exige published_at, validated_by et validated_at",
      !invalidPublished.ok && invalidPublished.error?.code === "23514",
      errorText(invalidPublished),
    );

    const adminCreate = await rest("POST", "articles", {
      token: tokens.admin,
      ...representation,
      body: {
        slug: `${prefix}-tmp-admin`,
        source_url: `https://example.com/${prefix}/tmp-admin`,
        original_locale: "fr",
        original_title: "Article temporaire admin",
        title: "Article temporaire admin",
        status: "draft",
      },
    });
    const tempArticleId = adminCreate.rows[0]?.id;
    if (tempArticleId) {
      cleanup.articles.push(tempArticleId);
    }
    check(
      "admin peut créer un article",
      adminCreate.ok && Boolean(tempArticleId),
      errorText(adminCreate),
    );

    const adminUpdate = await rest("PATCH", `articles?id=eq.${tempArticleId}`, {
      token: tokens.admin,
      ...representation,
      body: { title: "Article temporaire admin modifié" },
    });
    check(
      "admin peut modifier un article",
      adminUpdate.ok && adminUpdate.rows[0]?.title === "Article temporaire admin modifié",
      errorText(adminUpdate),
    );

    const adminDelete = await rest("DELETE", `articles?id=eq.${tempArticleId}`, {
      token: tokens.admin,
      ...representation,
    });
    if (adminDelete.ok && adminDelete.rows.length === 1) {
      cleanup.articles = cleanup.articles.filter((id) => id !== tempArticleId);
    }
    check(
      "admin peut supprimer un article",
      adminDelete.ok && adminDelete.rows.length === 1,
      errorText(adminDelete),
    );

    const adminAll = await rest("GET", "articles?select=id,is_premium", { token: tokens.admin });
    check(
      "admin voit l'article premium",
      adminAll.ok &&
        adminAll.rows.find((row) => row.id === d.article.pubPremium.id)?.is_premium === true,
    );
  }

  // --- analyse approfondie (service_role uniquement) ------------------------
  group("Colonne deep_analysis");
  for (const table of ["articles", "article_translations"]) {
    for (const [label, token] of [
      ["anon", undefined],
      ["free", tokens.a],
      ["pro", tokens.pro],
      ["admin", tokens.admin],
    ]) {
      const res = await rest("GET", `${table}?select=deep_analysis&limit=1`, { token });
      check(
        `${label} ne peut pas lire ${table}.deep_analysis directement`,
        !res.ok && res.error?.code === "42501",
        errorText(res),
      );
    }
  }

  // --- admin_list_users ----------------------------------------------------
  group("Fonction admin_list_users");
  {
    const body = { p_user_id: users.a.id };
    const free = await rest("POST", "rpc/admin_list_users", { token: tokens.a, body });
    check("un free ne peut pas lister les utilisateurs", !free.ok, errorText(free));

    const admin = await rest("POST", "rpc/admin_list_users", { token: tokens.admin, body });
    check(
      "admin retrouve un utilisateur et son rôle",
      admin.ok && admin.rows.length === 1 && admin.rows[0].role === "free",
      errorText(admin),
    );
  }

  // --- article_translations ------------------------------------------------
  group("Table article_translations");
  {
    const expectKeys = (rows) => {
      const freeFr = rows.some((r) => r.article_id === d.article.pubFree.id && r.locale === "fr");
      const freeEn = rows.some((r) => r.article_id === d.article.pubFree.id && r.locale === "en");
      const premFr = rows.some(
        (r) => r.article_id === d.article.pubPremium.id && r.locale === "fr",
      );
      return { freeFr, freeEn, premFr };
    };

    const anon = await rest("GET", "article_translations?select=article_id,locale,status");
    let flags = expectKeys(anon.rows);
    check(
      "anon : seule la traduction publiée d'un article gratuit publié est visible",
      anon.ok && flags.freeFr && !flags.freeEn && !flags.premFr,
      JSON.stringify(flags),
    );

    const aRows = await rest("GET", "article_translations?select=article_id,locale,status", {
      token: tokens.a,
    });
    flags = expectKeys(aRows.rows);
    check(
      "free (A) : ni brouillon de traduction, ni traduction premium",
      aRows.ok && flags.freeFr && !flags.freeEn && !flags.premFr,
      JSON.stringify(flags),
    );

    const bRows = await rest("GET", "article_translations?select=article_id,locale,status", {
      token: tokens.b,
    });
    flags = expectKeys(bRows.rows);
    check(
      "free (B) : ni brouillon de traduction, ni traduction premium",
      bRows.ok && flags.freeFr && !flags.freeEn && !flags.premFr,
      JSON.stringify(flags),
    );

    for (const key of ["pro", "biz"]) {
      const res = await rest("GET", "article_translations?select=article_id,locale,status", {
        token: tokens[key],
      });
      flags = expectKeys(res.rows);
      check(
        `${key} : traductions publiées des articles gratuits et premium, pas les brouillons`,
        res.ok && flags.freeFr && !flags.freeEn && flags.premFr,
        JSON.stringify(flags),
      );
    }

    const adminRows = await rest("GET", "article_translations?select=article_id,locale,status", {
      token: tokens.admin,
    });
    flags = expectKeys(adminRows.rows);
    check(
      "admin voit toutes les traductions (y compris brouillons)",
      adminRows.ok && flags.freeFr && flags.freeEn && flags.premFr,
      JSON.stringify(flags),
    );

    const freeInsert = await rest("POST", "article_translations", {
      token: tokens.a,
      ...representation,
      body: {
        article_id: d.article.draftA.id,
        locale: "fr",
        title: "Traduction interdite",
        status: "draft",
      },
    });
    check("un free ne peut pas créer de traduction", !freeInsert.ok, errorText(freeInsert));

    const freeUpdate = await rest(
      "PATCH",
      `article_translations?article_id=eq.${d.article.pubFree.id}&locale=eq.en`,
      { token: tokens.a, ...representation, body: { title: "Hacked" } },
    );
    check(
      "un free ne peut pas modifier une traduction",
      deniedWrite(freeUpdate),
      errorText(freeUpdate),
    );

    const adminInsert = await rest("POST", "article_translations", {
      token: tokens.admin,
      ...representation,
      body: {
        article_id: d.article.draftA.id,
        locale: "fr",
        title: "Traduction admin temporaire",
        status: "draft",
      },
    });
    check("admin peut créer une traduction", adminInsert.ok, errorText(adminInsert));

    const invalidPublished = await rest("POST", "article_translations", {
      token: tokens.admin,
      ...representation,
      body: {
        article_id: d.article.draftA.id,
        locale: "en",
        title: "Traduction publiée sans validation",
        status: "published",
      },
    });
    check(
      "contrainte : une traduction publiée exige validated_by et validated_at",
      !invalidPublished.ok && invalidPublished.error?.code === "23514",
      errorText(invalidPublished),
    );

    const adminUpdate = await rest(
      "PATCH",
      `article_translations?article_id=eq.${d.article.draftA.id}&locale=eq.fr`,
      { token: tokens.admin, ...representation, body: { title: "Traduction admin modifiée" } },
    );
    check(
      "admin peut modifier une traduction",
      adminUpdate.ok && adminUpdate.rows.length === 1,
      errorText(adminUpdate),
    );

    const adminDelete = await rest(
      "DELETE",
      `article_translations?article_id=eq.${d.article.draftA.id}&locale=eq.fr`,
      { token: tokens.admin, ...representation },
    );
    check(
      "admin peut supprimer une traduction",
      adminDelete.ok && adminDelete.rows.length === 1,
      errorText(adminDelete),
    );
  }

  // --- article_categories --------------------------------------------------
  group("Table article_categories");
  {
    const linkKey = (rows, articleId) =>
      rows.some((row) => row.article_id === articleId && row.category_id === d.category.id);

    const anon = await rest("GET", "article_categories?select=article_id,category_id");
    check(
      "anon ne voit que le lien de l'article gratuit publié",
      anon.ok &&
        linkKey(anon.rows, d.article.pubFree.id) &&
        !linkKey(anon.rows, d.article.pubPremium.id),
      errorText(anon),
    );

    for (const key of ["a", "b"]) {
      const res = await rest("GET", "article_categories?select=article_id,category_id", {
        token: tokens[key],
      });
      check(
        `${key} ne voit pas le lien de l'article premium`,
        res.ok &&
          linkKey(res.rows, d.article.pubFree.id) &&
          !linkKey(res.rows, d.article.pubPremium.id),
        errorText(res),
      );
    }

    for (const key of ["pro", "biz", "admin"]) {
      const res = await rest("GET", "article_categories?select=article_id,category_id", {
        token: tokens[key],
      });
      check(
        `${key} voit les liens des articles gratuits et premium`,
        res.ok &&
          linkKey(res.rows, d.article.pubFree.id) &&
          linkKey(res.rows, d.article.pubPremium.id),
        errorText(res),
      );
    }

    const freeInsert = await rest("POST", "article_categories", {
      token: tokens.a,
      ...representation,
      body: { article_id: d.article.draftA.id, category_id: d.category.id },
    });
    check(
      "un free ne peut pas ajouter de catégorie à un article",
      !freeInsert.ok,
      errorText(freeInsert),
    );

    const freeDelete = await rest(
      "DELETE",
      `article_categories?article_id=eq.${d.article.pubFree.id}&category_id=eq.${d.category.id}`,
      { token: tokens.a, ...representation },
    );
    check(
      "un free ne peut pas retirer une catégorie",
      deniedWrite(freeDelete),
      errorText(freeDelete),
    );

    const adminInsert = await rest("POST", "article_categories", {
      token: tokens.admin,
      ...representation,
      body: { article_id: d.article.draftA.id, category_id: d.category.id },
    });
    check("admin peut lier un article à une catégorie", adminInsert.ok, errorText(adminInsert));

    const adminDelete = await rest(
      "DELETE",
      `article_categories?article_id=eq.${d.article.draftA.id}&category_id=eq.${d.category.id}`,
      { token: tokens.admin, ...representation },
    );
    check(
      "admin peut retirer une catégorie d'un article",
      adminDelete.ok && adminDelete.rows.length === 1,
      errorText(adminDelete),
    );
  }

  // --- vulnerabilities -----------------------------------------------------
  group("Table vulnerabilities");
  {
    for (const [label, token] of [
      ["anon", undefined],
      ["free A", tokens.a],
      ["pro", tokens.pro],
      ["admin", tokens.admin],
    ]) {
      const res = await rest(
        "GET",
        `vulnerabilities?select=id,cve_id&id=eq.${d.vulnerability.id}`,
        {
          token,
        },
      );
      check(
        `${label} lit une vulnérabilité publique`,
        res.ok && res.rows.length === 1,
        errorText(res),
      );
    }

    const freeInsert = await rest("POST", "vulnerabilities", {
      token: tokens.a,
      ...representation,
      body: {
        cve_id: `CVE-2099-${crypto.randomInt(100000, 999999)}`,
        description: "Interdite",
      },
    });
    check("un free ne peut pas créer de vulnérabilité", !freeInsert.ok, errorText(freeInsert));

    const freeUpdate = await rest("PATCH", `vulnerabilities?id=eq.${d.vulnerability.id}`, {
      token: tokens.a,
      ...representation,
      body: { title: "Hacked" },
    });
    check(
      "un free ne peut pas modifier une vulnérabilité",
      deniedWrite(freeUpdate),
      errorText(freeUpdate),
    );

    const freeDelete = await rest("DELETE", `vulnerabilities?id=eq.${d.vulnerability.id}`, {
      token: tokens.a,
      ...representation,
    });
    check(
      "un free ne peut pas supprimer une vulnérabilité",
      deniedWrite(freeDelete),
      errorText(freeDelete),
    );

    const tempCve = `CVE-2099-${crypto.randomInt(100000, 999999)}`;
    const adminInsert = await rest("POST", "vulnerabilities", {
      token: tokens.admin,
      ...representation,
      body: {
        cve_id: tempCve,
        description: "Vulnérabilité temporaire admin",
        severity: "low",
      },
    });
    const tempId = adminInsert.rows[0]?.id;
    if (tempId) {
      cleanup.vulnerabilities.push(tempId);
    }
    check(
      "admin peut créer une vulnérabilité",
      adminInsert.ok && Boolean(tempId),
      errorText(adminInsert),
    );

    const adminUpdate = await rest("PATCH", `vulnerabilities?id=eq.${tempId}`, {
      token: tokens.admin,
      ...representation,
      body: { severity: "critical" },
    });
    check(
      "admin peut modifier une vulnérabilité",
      adminUpdate.ok && adminUpdate.rows[0]?.severity === "critical",
      errorText(adminUpdate),
    );

    const adminDelete = await rest("DELETE", `vulnerabilities?id=eq.${tempId}`, {
      token: tokens.admin,
      ...representation,
    });
    if (adminDelete.ok && adminDelete.rows.length === 1) {
      cleanup.vulnerabilities = cleanup.vulnerabilities.filter((id) => id !== tempId);
    }
    check(
      "admin peut supprimer une vulnérabilité",
      adminDelete.ok && adminDelete.rows.length === 1,
      errorText(adminDelete),
    );
  }

  // --- ingest_items --------------------------------------------------------
  group("Table ingest_items");
  {
    const anon = await rest("GET", "ingest_items?select=id");
    check("anon n'a aucun accès à ingest_items", deniedRead(anon), `HTTP ${anon.status}`);

    for (const key of ["a", "b", "pro", "biz"]) {
      const res = await rest("GET", "ingest_items?select=id", { token: tokens[key] });
      check(
        `${key} ne voit aucun élément d'ingestion`,
        res.ok && !contains(res.rows, "id", d.ingestItem.id),
        errorText(res),
      );
    }

    const admin = await rest("GET", "ingest_items?select=id", { token: tokens.admin });
    check(
      "admin voit les éléments d'ingestion",
      admin.ok && contains(admin.rows, "id", d.ingestItem.id),
      errorText(admin),
    );

    const freeInsert = await rest("POST", "ingest_items", {
      token: tokens.a,
      ...representation,
      body: { url_hash: crypto.createHash("sha256").update(`${prefix}-forbidden`).digest("hex") },
    });
    check(
      "un free ne peut pas insérer d'élément d'ingestion",
      !freeInsert.ok,
      errorText(freeInsert),
    );

    const adminInsert = await rest("POST", "ingest_items", {
      token: tokens.admin,
      ...representation,
      body: { url_hash: crypto.createHash("sha256").update(`${prefix}-admin`).digest("hex") },
    });
    check(
      "même admin ne peut pas insérer directement (écriture service_role)",
      !adminInsert.ok,
      errorText(adminInsert),
    );

    const freeDelete = await rest("DELETE", `ingest_items?id=eq.${d.ingestItem.id}`, {
      token: tokens.a,
      ...representation,
    });
    check(
      "un free ne peut pas supprimer d'élément d'ingestion",
      deniedWrite(freeDelete),
      errorText(freeDelete),
    );
    const exists = await rest("GET", `ingest_items?select=id&id=eq.${d.ingestItem.id}`, {
      service: true,
    });
    check("élément d'ingestion toujours présent", exists.rows.length === 1);
  }

  // --- ai_analyses ---------------------------------------------------------
  group("Table ai_analyses");
  {
    const anon = await rest("GET", "ai_analyses?select=id");
    check("anon n'a aucun accès à ai_analyses", deniedRead(anon), `HTTP ${anon.status}`);

    for (const key of ["a", "b", "pro", "biz"]) {
      const res = await rest("GET", "ai_analyses?select=id", { token: tokens[key] });
      check(
        `${key} ne voit aucune analyse IA`,
        res.ok && !contains(res.rows, "id", d.aiAnalysis.id),
        errorText(res),
      );
    }

    const admin = await rest("GET", "ai_analyses?select=id", { token: tokens.admin });
    check(
      "admin voit les analyses IA",
      admin.ok && contains(admin.rows, "id", d.aiAnalysis.id),
      errorText(admin),
    );

    const freeInsert = await rest("POST", "ai_analyses", {
      token: tokens.a,
      ...representation,
      body: { article_id: d.article.pubFree.id, level: "quick_summary", prompt_version: "x" },
    });
    check("un free ne peut pas insérer d'analyse IA", !freeInsert.ok, errorText(freeInsert));

    const adminInsert = await rest("POST", "ai_analyses", {
      token: tokens.admin,
      ...representation,
      body: { article_id: d.article.pubFree.id, level: "quick_summary", prompt_version: "x" },
    });
    check(
      "même admin ne peut pas insérer directement d'analyse IA",
      !adminInsert.ok,
      errorText(adminInsert),
    );
  }

  // --- admin_logs ----------------------------------------------------------
  group("Table admin_logs");
  {
    const anon = await rest("GET", "admin_logs?select=id");
    check("anon n'a aucun accès à admin_logs", deniedRead(anon), `HTTP ${anon.status}`);

    for (const key of ["a", "pro", "biz"]) {
      const res = await rest("GET", "admin_logs?select=id", { token: tokens[key] });
      check(
        `${key} ne voit aucun journal d'administration`,
        res.ok && !contains(res.rows, "id", d.adminLog.id),
        errorText(res),
      );
    }

    const admin = await rest("GET", "admin_logs?select=id", { token: tokens.admin });
    check(
      "admin voit les journaux d'administration",
      admin.ok && contains(admin.rows, "id", d.adminLog.id),
      errorText(admin),
    );

    const freeInsert = await rest("POST", "admin_logs", {
      token: tokens.a,
      ...representation,
      body: { action: `${prefix}-forbidden` },
    });
    check("un free ne peut pas insérer dans admin_logs", !freeInsert.ok, errorText(freeInsert));

    const adminInsert = await rest("POST", "admin_logs", {
      token: tokens.admin,
      ...representation,
      body: { action: `${prefix}-admin-direct` },
    });
    check(
      "admin ne peut pas insérer directement dans admin_logs",
      !adminInsert.ok,
      errorText(adminInsert),
    );
  }

  // --- automation_logs -----------------------------------------------------
  group("Table automation_logs");
  {
    const anon = await rest("GET", "automation_logs?select=id");
    check("anon n'a aucun accès à automation_logs", deniedRead(anon), `HTTP ${anon.status}`);

    for (const key of ["a", "pro", "biz"]) {
      const res = await rest("GET", "automation_logs?select=id", { token: tokens[key] });
      check(
        `${key} ne voit aucun journal d'automatisation`,
        res.ok && !contains(res.rows, "id", d.automationLog.id),
        errorText(res),
      );
    }

    const admin = await rest("GET", "automation_logs?select=id", { token: tokens.admin });
    check(
      "admin voit les journaux d'automatisation",
      admin.ok && contains(admin.rows, "id", d.automationLog.id),
      errorText(admin),
    );

    const freeInsert = await rest("POST", "automation_logs", {
      token: tokens.a,
      ...representation,
      body: { run_id: `${prefix}-forbidden`, workflow_name: "x", status: "success" },
    });
    check(
      "un free ne peut pas insérer dans automation_logs",
      !freeInsert.ok,
      errorText(freeInsert),
    );
  }

  // --- article_views + record_article_view --------------------------------
  group("Table article_views et fonction record_article_view");
  {
    const anon = await rest("GET", "article_views?select=id");
    check("anon n'a aucun accès à article_views", deniedRead(anon), `HTTP ${anon.status}`);

    for (const key of ["a", "pro", "biz"]) {
      const res = await rest("GET", "article_views?select=article_id", { token: tokens[key] });
      check(`${key} ne voit aucune vue d'article`, res.ok && res.rows.length === 0, errorText(res));
    }

    const admin = await rest(
      "GET",
      `article_views?select=article_id&article_id=eq.${d.article.pubFree.id}`,
      { token: tokens.admin },
    );
    check("admin voit les vues des articles", admin.ok && admin.rows.length >= 1, errorText(admin));

    const rpcAnon = await rest("POST", "rpc/record_article_view", {
      body: { p_article_id: d.article.pubFree.id, p_visitor_hash: "b".repeat(32) },
    });
    check("anon peut enregistrer une vue via record_article_view", rpcAnon.ok, errorText(rpcAnon));

    const rpcAuth = await rest("POST", "rpc/record_article_view", {
      token: tokens.a,
      body: { p_article_id: d.article.pubFree.id, p_visitor_hash: "c".repeat(32) },
    });
    check("un utilisateur connecté peut enregistrer une vue", rpcAuth.ok, errorText(rpcAuth));

    const rpcDraft = await rest("POST", "rpc/record_article_view", {
      body: { p_article_id: d.article.draftA.id, p_visitor_hash: "d".repeat(32) },
    });
    check("record_article_view ne crée rien pour un brouillon", rpcDraft.ok, errorText(rpcDraft));

    const rpcInvalid = await rest("POST", "rpc/record_article_view", {
      body: { p_article_id: d.article.pubFree.id, p_visitor_hash: "xyz" },
    });
    check(
      "record_article_view rejette une empreinte invalide",
      !rpcInvalid.ok && rpcInvalid.error?.code === "22023",
      errorText(rpcInvalid),
    );

    const countFree = await rest(
      "GET",
      `article_views?select=id&article_id=eq.${d.article.pubFree.id}`,
      { service: true },
    );
    const countDraft = await rest(
      "GET",
      `article_views?select=id&article_id=eq.${d.article.draftA.id}`,
      { service: true },
    );
    check(
      "les vues valides ont été enregistrées (3)",
      countFree.rows.length === 3,
      `obtenu ${countFree.rows.length}`,
    );
    check("aucune vue enregistrée pour le brouillon", countDraft.rows.length === 0);

    const adminInsert = await rest("POST", "article_views", {
      token: tokens.admin,
      ...representation,
      body: { article_id: d.article.pubFree.id, visitor_hash: "e".repeat(32) },
    });
    check(
      "insertion directe dans article_views refusée (même admin)",
      !adminInsert.ok,
      errorText(adminInsert),
    );
  }

  // --- bookmarks -----------------------------------------------------------
  group("Table bookmarks");
  {
    const anon = await rest("GET", "bookmarks?select=user_id,article_id");
    check("anon n'a aucun accès à bookmarks", deniedRead(anon), `HTTP ${anon.status}`);

    for (const key of ["a", "b"]) {
      const res = await rest("GET", "bookmarks?select=user_id,article_id", { token: tokens[key] });
      check(
        `${key} ne voit que ses propres favoris`,
        res.ok &&
          res.rows.length === 1 &&
          res.rows[0].user_id === users[key].id &&
          res.rows[0].article_id === d.article.pubFree.id,
        errorText(res),
      );
    }

    const admin = await rest("GET", "bookmarks?select=user_id", { token: tokens.admin });
    check(
      "admin ne voit pas les favoris des autres",
      admin.ok &&
        !contains(admin.rows, "user_id", users.a.id) &&
        !contains(admin.rows, "user_id", users.b.id),
      errorText(admin),
    );

    const ownInsert = await rest("POST", "bookmarks", {
      token: tokens.a,
      ...representation,
      body: { user_id: users.a.id, article_id: d.article.draftA.id },
    });
    check(
      "A peut ajouter son propre favori",
      ownInsert.ok && ownInsert.rows.length === 1,
      errorText(ownInsert),
    );

    const otherInsert = await rest("POST", "bookmarks", {
      token: tokens.a,
      ...representation,
      body: { user_id: users.b.id, article_id: d.article.draftA.id },
    });
    check("A ne peut pas ajouter un favori à B", !otherInsert.ok, errorText(otherInsert));

    const deleteOther = await rest(
      "DELETE",
      `bookmarks?user_id=eq.${users.b.id}&article_id=eq.${d.article.pubFree.id}`,
      { token: tokens.a, ...representation },
    );
    check(
      "A ne peut pas supprimer le favori de B",
      deniedWrite(deleteOther),
      errorText(deleteOther),
    );
    const bBookmark = await rest(
      "GET",
      `bookmarks?select=user_id&user_id=eq.${users.b.id}&article_id=eq.${d.article.pubFree.id}`,
      { service: true },
    );
    check("favori de B toujours présent", bBookmark.rows.length === 1);

    const deleteOwn = await rest(
      "DELETE",
      `bookmarks?user_id=eq.${users.a.id}&article_id=eq.${d.article.draftA.id}`,
      { token: tokens.a, ...representation },
    );
    check(
      "A peut supprimer son propre favori",
      deleteOwn.ok && deleteOwn.rows.length === 1,
      errorText(deleteOwn),
    );
  }

  // --- reading_history -----------------------------------------------------
  group("Table reading_history");
  {
    const anon = await rest("GET", "reading_history?select=user_id,article_id");
    check("anon n'a aucun accès à reading_history", deniedRead(anon), `HTTP ${anon.status}`);

    for (const key of ["a", "b"]) {
      const res = await rest("GET", "reading_history?select=user_id,article_id,progress", {
        token: tokens[key],
      });
      check(
        `${key} ne voit que son propre historique`,
        res.ok &&
          res.rows.length === 1 &&
          res.rows[0].user_id === users[key].id &&
          res.rows[0].article_id === d.article.pubFree.id,
        errorText(res),
      );
    }

    const admin = await rest("GET", "reading_history?select=user_id", { token: tokens.admin });
    check(
      "admin ne voit pas l'historique des autres",
      admin.ok &&
        !contains(admin.rows, "user_id", users.a.id) &&
        !contains(admin.rows, "user_id", users.b.id),
      errorText(admin),
    );

    const ownUpdate = await rest(
      "PATCH",
      `reading_history?user_id=eq.${users.a.id}&article_id=eq.${d.article.pubFree.id}`,
      { token: tokens.a, ...representation, body: { progress: 50 } },
    );
    check(
      "A peut mettre à jour sa progression",
      ownUpdate.ok && ownUpdate.rows[0]?.progress === 50,
      errorText(ownUpdate),
    );

    const otherUpdate = await rest(
      "PATCH",
      `reading_history?user_id=eq.${users.b.id}&article_id=eq.${d.article.pubFree.id}`,
      { token: tokens.a, ...representation, body: { progress: 10 } },
    );
    check(
      "A ne peut pas modifier la progression de B",
      deniedWrite(otherUpdate),
      errorText(otherUpdate),
    );
    const histB = await rest(
      "GET",
      `reading_history?select=progress&user_id=eq.${users.b.id}&article_id=eq.${d.article.pubFree.id}`,
      { service: true },
    );
    check("progression de B inchangée", histB.rows[0]?.progress === null);

    const ownInsert = await rest("POST", "reading_history", {
      token: tokens.a,
      ...representation,
      body: { user_id: users.a.id, article_id: d.article.draftA.id, progress: 20 },
    });
    check("A peut ajouter une lecture", ownInsert.ok, errorText(ownInsert));

    const otherInsert = await rest("POST", "reading_history", {
      token: tokens.a,
      ...representation,
      body: { user_id: users.b.id, article_id: d.article.draftA.id, progress: 20 },
    });
    check("A ne peut pas ajouter une lecture à B", !otherInsert.ok, errorText(otherInsert));

    const deleteOwn = await rest(
      "DELETE",
      `reading_history?user_id=eq.${users.a.id}&article_id=eq.${d.article.draftA.id}`,
      { token: tokens.a, ...representation },
    );
    check(
      "A peut supprimer sa propre lecture",
      deleteOwn.ok && deleteOwn.rows.length === 1,
      errorText(deleteOwn),
    );

    const deleteOther = await rest(
      "DELETE",
      `reading_history?user_id=eq.${users.b.id}&article_id=eq.${d.article.pubFree.id}`,
      { token: tokens.a, ...representation },
    );
    check(
      "A ne peut pas supprimer la lecture de B",
      deniedWrite(deleteOther),
      errorText(deleteOther),
    );
    const histBAfter = await rest(
      "GET",
      `reading_history?select=user_id&user_id=eq.${users.b.id}&article_id=eq.${d.article.pubFree.id}`,
      { service: true },
    );
    check("lecture de B toujours présente", histBAfter.rows.length === 1);
  }

  // --- alerts --------------------------------------------------------------
  group("Table alerts");
  {
    const anon = await rest("GET", "alerts?select=id,user_id");
    check("anon n'a aucun accès à alerts", deniedRead(anon), `HTTP ${anon.status}`);

    for (const key of ["a", "b"]) {
      const own = key === "a" ? d.alertA : d.alertB;
      const res = await rest("GET", "alerts?select=id,user_id", { token: tokens[key] });
      check(
        `${key} ne voit que ses propres alertes`,
        res.ok &&
          res.rows.length === 1 &&
          res.rows[0].user_id === users[key].id &&
          res.rows[0].id === own.id,
        errorText(res),
      );
    }

    const admin = await rest("GET", "alerts?select=id,user_id", { token: tokens.admin });
    check(
      "admin ne voit pas les alertes des autres",
      admin.ok &&
        !contains(admin.rows, "id", d.alertA.id) &&
        !contains(admin.rows, "id", d.alertB.id),
      errorText(admin),
    );

    const ownInsert = await rest("POST", "alerts", {
      token: tokens.a,
      ...representation,
      body: { user_id: users.a.id, name: `${prefix} alerte créée`, frequency: "instant" },
    });
    const newAlertId = ownInsert.rows[0]?.id;
    check("A peut créer une alerte", ownInsert.ok && Boolean(newAlertId), errorText(ownInsert));

    // A possède déjà deux alertes : la troisième passe, la quatrième non.
    const third = await rest("POST", "alerts", {
      token: tokens.a,
      ...representation,
      body: { user_id: users.a.id, name: `${prefix} troisième` },
    });
    const fourth = await rest("POST", "alerts", {
      token: tokens.a,
      ...representation,
      body: { user_id: users.a.id, name: `${prefix} quatrième` },
    });
    check(
      "un compte gratuit est limité à 3 alertes",
      third.ok && !fourth.ok && JSON.stringify(fourth).includes("alert_limit_reached"),
      errorText(fourth),
    );
    await rest("DELETE", `alerts?id=eq.${third.rows[0]?.id}`, { service: true });

    const forbiddenRun = await rest("POST", "rpc/notify_article_alerts", {
      token: tokens.a,
      body: { p_article_id: d.article.pubFree.id },
    });
    check("un client ne peut pas envoyer les alertes", !forbiddenRun.ok, errorText(forbiddenRun));

    const runs = await rest("GET", "article_alert_runs?select=article_id", { token: tokens.a });
    check("un client ne lit pas le suivi des envois", deniedRead(runs), `HTTP ${runs.status}`);

    const otherInsert = await rest("POST", "alerts", {
      token: tokens.a,
      ...representation,
      body: { user_id: users.b.id, name: `${prefix} alerte interdite`, frequency: "instant" },
    });
    check("A ne peut pas créer une alerte pour B", !otherInsert.ok, errorText(otherInsert));

    const ownUpdate = await rest("PATCH", `alerts?id=eq.${newAlertId}`, {
      token: tokens.a,
      ...representation,
      body: { name: `${prefix} alerte modifiée` },
    });
    check(
      "A peut modifier son alerte",
      ownUpdate.ok && ownUpdate.rows[0]?.name === `${prefix} alerte modifiée`,
      errorText(ownUpdate),
    );

    const otherUpdate = await rest("PATCH", `alerts?id=eq.${d.alertB.id}`, {
      token: tokens.a,
      ...representation,
      body: { name: "Hacked" },
    });
    check("A ne peut pas modifier l'alerte de B", deniedWrite(otherUpdate), errorText(otherUpdate));
    const alertBCheck = await rest("GET", `alerts?select=name&id=eq.${d.alertB.id}`, {
      service: true,
    });
    check("alerte de B inchangée", alertBCheck.rows[0]?.name === d.alertB.name);

    const deleteOwn = await rest("DELETE", `alerts?id=eq.${newAlertId}`, {
      token: tokens.a,
      ...representation,
    });
    check(
      "A peut supprimer son alerte",
      deleteOwn.ok && deleteOwn.rows.length === 1,
      errorText(deleteOwn),
    );

    const deleteOther = await rest("DELETE", `alerts?id=eq.${d.alertB.id}`, {
      token: tokens.a,
      ...representation,
    });
    check(
      "A ne peut pas supprimer l'alerte de B",
      deniedWrite(deleteOther),
      errorText(deleteOther),
    );
    const alertBExists = await rest("GET", `alerts?select=id&id=eq.${d.alertB.id}`, {
      service: true,
    });
    check("alerte de B toujours présente", alertBExists.rows.length === 1);
  }

  // --- notifications -------------------------------------------------------
  group("Table notifications");
  {
    const anon = await rest("GET", "notifications?select=id,user_id");
    check("anon n'a aucun accès à notifications", deniedRead(anon), `HTTP ${anon.status}`);

    for (const key of ["a", "b"]) {
      const own = key === "a" ? d.notifA : d.notifB;
      const res = await rest("GET", "notifications?select=id,user_id", { token: tokens[key] });
      check(
        `${key} ne voit que ses propres notifications`,
        res.ok &&
          res.rows.length === 1 &&
          res.rows[0].id === own.id &&
          res.rows[0].user_id === users[key].id,
        errorText(res),
      );
    }

    const admin = await rest("GET", "notifications?select=id", { token: tokens.admin });
    check(
      "admin ne voit pas les notifications des autres",
      admin.ok &&
        !contains(admin.rows, "id", d.notifA.id) &&
        !contains(admin.rows, "id", d.notifB.id),
      errorText(admin),
    );

    const ownUpdate = await rest("PATCH", `notifications?id=eq.${d.notifA.id}`, {
      token: tokens.a,
      ...representation,
      body: { read_at: nowIso },
    });
    check(
      "A peut marquer sa notification comme lue",
      ownUpdate.ok && Boolean(ownUpdate.rows[0]?.read_at),
      errorText(ownUpdate),
    );

    const otherUpdate = await rest("PATCH", `notifications?id=eq.${d.notifB.id}`, {
      token: tokens.a,
      ...representation,
      body: { read_at: nowIso },
    });
    check(
      "A ne peut pas modifier la notification de B",
      deniedWrite(otherUpdate),
      errorText(otherUpdate),
    );
    const notifB = await rest("GET", `notifications?select=read_at&id=eq.${d.notifB.id}`, {
      service: true,
    });
    check("notification de B toujours non lue", notifB.rows[0]?.read_at === null);

    const titleUpdate = await rest("PATCH", `notifications?id=eq.${d.notifA.id}`, {
      token: tokens.a,
      ...representation,
      body: { title: "Titre modifié" },
    });
    check(
      "A ne peut pas modifier le titre d'une notification (colonne non accordée)",
      !titleUpdate.ok,
      errorText(titleUpdate),
    );

    const freeInsert = await rest("POST", "notifications", {
      token: tokens.a,
      ...representation,
      body: { user_id: users.a.id, type: "system", title: "Interdite" },
    });
    check("un free ne peut pas créer de notification", !freeInsert.ok, errorText(freeInsert));

    const deleteOther = await rest("DELETE", `notifications?id=eq.${d.notifB.id}`, {
      token: tokens.a,
      ...representation,
    });
    check(
      "A ne peut pas supprimer la notification de B",
      deniedWrite(deleteOther),
      errorText(deleteOther),
    );

    const deleteOwn = await rest("DELETE", `notifications?id=eq.${d.notifA.id}`, {
      token: tokens.a,
      ...representation,
    });
    check(
      "A peut supprimer sa notification",
      deleteOwn.ok && deleteOwn.rows.length === 1,
      errorText(deleteOwn),
    );
    const notifBExists = await rest("GET", `notifications?select=id&id=eq.${d.notifB.id}`, {
      service: true,
    });
    check("notification de B toujours présente", notifBExists.rows.length === 1);
  }

  // --- newsletter_subscribers ---------------------------------------------
  group("Table newsletter_subscribers");
  {
    const anon = await rest("GET", "newsletter_subscribers?select=id");
    check("anon n'a aucun accès à newsletter_subscribers", deniedRead(anon), `HTTP ${anon.status}`);

    for (const key of ["a", "b", "pro", "biz"]) {
      const res = await rest("GET", "newsletter_subscribers?select=id", { token: tokens[key] });
      check(
        `${key} ne voit aucun abonné newsletter`,
        res.ok && !contains(res.rows, "id", d.newsletter.id),
        errorText(res),
      );
    }

    const admin = await rest("GET", "newsletter_subscribers?select=id,email,status", {
      token: tokens.admin,
    });
    check(
      "admin voit les abonnés newsletter",
      admin.ok && contains(admin.rows, "id", d.newsletter.id),
      errorText(admin),
    );

    const freeUpdate = await rest("PATCH", `newsletter_subscribers?id=eq.${d.newsletter.id}`, {
      token: tokens.a,
      ...representation,
      body: { status: "confirmed" },
    });
    check(
      "un free ne peut pas modifier un abonné newsletter",
      deniedWrite(freeUpdate),
      errorText(freeUpdate),
    );

    const freeInsert = await rest("POST", "newsletter_subscribers", {
      token: tokens.a,
      ...representation,
      body: { email: `rls.${runId}.forbidden@example.com`, locale: "fr" },
    });
    check("un free ne peut pas insérer d'abonné newsletter", !freeInsert.ok, errorText(freeInsert));

    const adminUpdate = await rest("PATCH", `newsletter_subscribers?id=eq.${d.newsletter.id}`, {
      token: tokens.admin,
      ...representation,
      body: { status: "confirmed" },
    });
    check(
      "admin peut modifier un abonné newsletter",
      adminUpdate.ok && adminUpdate.rows[0]?.status === "confirmed",
      errorText(adminUpdate),
    );

    const adminInsert = await rest("POST", "newsletter_subscribers", {
      token: tokens.admin,
      ...representation,
      body: { email: `rls.${runId}.admin-insert@example.com`, locale: "fr" },
    });
    check(
      "admin ne peut pas insérer directement d'abonné newsletter (service_role)",
      !adminInsert.ok,
      errorText(adminInsert),
    );
  }
}

// -----------------------------------------------------------------------------
// Exécution
// -----------------------------------------------------------------------------

let fatalError = null;

try {
  console.log(`\nCyberBrief AI — vérification base + RLS`);
  console.log(`Projet : ${URL}`);
  console.log(`Run    : ${runId}`);
  await setup();
  await runTests();
} catch (error) {
  fatalError = error;
  console.error(`\nERREUR FATALE : ${error?.stack ?? error}`);
} finally {
  try {
    await cleanupAll();
  } catch (error) {
    console.error(`ERREUR DE NETTOYAGE : ${error?.stack ?? error}`);
  }
}

const passed = results.filter((r) => r.ok).length;
const failed = results.filter((r) => !r.ok);

console.log(`\n────────────────────────────────────────────────────────────`);
console.log(`Résultat : ${passed}/${results.length} contrôles réussis`);
if (failed.length > 0) {
  console.log(`\nÉchecs :`);
  for (const failure of failed) {
    console.log(
      `  ✗ [${failure.group}] ${failure.name}${failure.detail ? ` — ${failure.detail}` : ""}`,
    );
  }
}
if (fatalError) {
  console.log(`\nErreur fatale : ${fatalError.message}`);
}

if (failed.length > 0 || fatalError) {
  process.exitCode = 1;
}
