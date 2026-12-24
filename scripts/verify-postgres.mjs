/**
 * CyberBrief AI — migrations, droits et règles SQL sur un PostgreSQL jetable.
 *
 * Crée deux bases temporaires, y applique toutes les migrations dans l'ordre,
 * exécute `tests/postgres/*.sql`, puis supprime ces bases.
 *
 * Deux bases : « ferme » utilise le socle réel ; dans « ouvert », tout nouvel
 * objet est accessible aux comptes, comme chez certains hébergeurs : un `revoke`
 * oublié dans une migration devient alors visible.
 *
 * TEST_DATABASE_URL : serveur PostgreSQL LOCAL, compte autorisé à créer des
 * bases. Aucune autre adresse n'est acceptée, et `.env.local` n'est jamais lu.
 * PSQL : chemin de `psql` s'il n'est pas dans le PATH.
 */

import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readdirSync } from "node:fs";
import path from "node:path";

const MIGRATIONS = "database";
const TESTS = "tests/postgres";
const ROLES = ["anon", "authenticated", "service_role", "cyberbrief_auth"];

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!process.env.TEST_DATABASE_URL) {
  fail("TEST_DATABASE_URL manquante, par exemple postgresql://postgres:motdepasse@localhost:5432");
}
const server = new URL(process.env.TEST_DATABASE_URL);
if (!["localhost", "127.0.0.1", "[::1]"].includes(server.hostname) || server.search) {
  fail("Refusé : ces tests ne s'exécutent que sur un serveur PostgreSQL local.");
}

const connection = {
  ...process.env,
  PGHOST: server.hostname.replace(/[[\]]/g, ""),
  PGPORT: server.port || "5432",
  PGUSER: decodeURIComponent(server.username) || "postgres",
  PGPASSWORD: decodeURIComponent(server.password),
  PGCLIENTENCODING: "UTF8",
};
// Une configuration PostgreSQL déjà présente ne doit pas détourner l'adresse.
for (const name of ["PGHOSTADDR", "PGSERVICE", "PGSERVICEFILE", "PGOPTIONS"]) {
  delete connection[name];
}

function psql(database, args) {
  return new Promise((resolve) => {
    const child = spawn(
      process.env.PSQL || "psql",
      ["-X", "-A", "-t", "-q", "-w", "-v", "ON_ERROR_STOP=1", "-d", database, ...args],
      { env: connection },
    );
    let output = "";
    let errors = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (errors += chunk));
    child.on("error", (error) => resolve({ ok: false, output, errors: error.message }));
    child.on("close", (code) => resolve({ ok: code === 0, output, errors }));
  });
}

async function must(database, args, step) {
  const result = await psql(database, args);
  if (!result.ok) throw new Error(`${step}\n${result.errors.trim()}`);
  return result.output.trim();
}

const sqlFiles = (folder) =>
  readdirSync(folder)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .map((file) => path.posix.join(folder, file));

let passed = 0;
let total = 0;
function check(name, condition, detail = "") {
  total += 1;
  if (condition) passed += 1;
  else console.error(`✗ ${name}${detail ? `\n  ${detail}` : ""}`);
}

/** Des demandes simultanées ne doivent ni dépasser la limite, ni se bloquer. */
async function checkConcurrency(database) {
  const attempts = await Promise.all(
    Array.from({ length: 30 }, (_, index) => {
      const keys = index % 2 ? "array['x','y']" : "array['y','x']";
      return psql(database, [
        "-c",
        `select public.take_rate_limit(${keys}, array[10,10], array[900,900])`,
      ]);
    }),
  );
  const allowed = attempts.filter((attempt) => attempt.ok && attempt.output.trim() === "0");
  check(
    "limites : 30 demandes simultanées, 10 permises, aucune erreur",
    allowed.length === 10 && attempts.every((attempt) => attempt.ok),
    `${allowed.length} permises, ${attempts.filter((attempt) => !attempt.ok).length} erreurs`,
  );
}

async function verify(database, mode) {
  const isBase = (file) => path.basename(file).startsWith("0000");
  const base =
    mode === "ferme" ? sqlFiles(MIGRATIONS).filter(isBase) : [`${TESTS}/support/ouvert.sql`];
  for (const file of base) {
    await must(database, ["-v", `mode=${mode}`, "-f", file], `Socle ${path.basename(file)}`);
  }
  for (const file of sqlFiles(MIGRATIONS).filter((name) => !isBase(name))) {
    await must(database, ["-1", "-f", file], `Migration ${path.basename(file)} (${mode})`);
  }
  await must(database, ["-1", "-f", `${TESTS}/support/donnees.sql`], "Données d'essai");

  for (const file of sqlFiles(TESTS)) {
    const label = `${path.basename(file, ".sql")} (${mode})`;
    const result = await psql(database, ["-f", file]);
    const rows = [...result.output.matchAll(/^RES\|(.*)\|([tf]?)\r?$/gm)];
    check(
      `${label} : exécution complète`,
      result.ok && rows.length > 0,
      result.errors.trim() || "aucun résultat",
    );
    for (const [, name, outcome] of rows) check(`${label} : ${name}`, outcome === "t");
  }
}

const created = [];
let crash;
let version = "";
let missingRoles = [];
try {
  version = await must("postgres", ["-c", "show server_version"], "Connexion à PostgreSQL");
  const existing = await must("postgres", ["-c", "select rolname from pg_roles"], "Rôles");
  missingRoles = ROLES.filter((role) => !existing.split(/\r?\n/).includes(role));
  for (const role of missingRoles) {
    await must("postgres", ["-c", `create role ${role}`], `Rôle ${role}`);
  }

  const modes = ["ouvert", "ferme"];
  for (let index = 0; index < modes.length; index += 1) {
    const database = `cyberbrief_test_${randomBytes(6).toString("hex")}`;
    await must(
      "postgres",
      ["-c", `create database ${database} template template0 encoding 'UTF8'`],
      "Création de la base",
    );
    created.push(database);
  }
  const runs = await Promise.allSettled(modes.map((mode, index) => verify(created[index], mode)));
  const failure = runs.find((run) => run.status === "rejected");
  if (failure) throw failure.reason;
  await checkConcurrency(created[0]);
} catch (error) {
  crash = error;
} finally {
  // Seulement ce que ce script a créé.
  for (const database of created) {
    const result = await psql("postgres", ["-c", `drop database ${database} with (force)`]);
    if (!result.ok) console.error(`Base ${database} non supprimée : ${result.errors.trim()}`);
  }
  for (const role of missingRoles) await psql("postgres", ["-c", `drop role if exists ${role}`]);
}

if (crash) fail(`✗ ${crash.message}`);
console.log(`${passed}/${total} contrôles réussis (PostgreSQL ${version}, base jetable)`);
if (passed !== total) process.exitCode = 1;
