/**
 * CyberBrief AI — prépare les bases du serveur personnel.
 *
 * Lancé par `deploy/server.sh` dans un conteneur, sur le réseau privé de Docker :
 * migrations du site, puis base séparée de n8n. Le relancer ne refait que ce qui
 * manque. Les mots de passe viennent de `deploy/.env`.
 */

import { pathToFileURL } from "node:url";

import pg from "pg";

import { checkServerPassword, installDatabase } from "./setup-database.mjs";

/**
 * Base de n8n, avec son propre compte : il ne voit pas celle du site.
 *
 * @param {{ serverUrl: string; password: string; name?: string }} options
 */
export async function installN8nDatabase({ serverUrl, password, name = "n8n" }) {
  checkServerPassword(password);
  const url = new URL(serverUrl);
  url.pathname = "/postgres";
  const admin = new pg.Client({ connectionString: url.toString() });
  await admin.connect();

  try {
    const role = admin.escapeIdentifier(name);
    const accounts = await admin.query("select 1 from pg_roles where rolname = $1", [name]);
    await admin.query(
      `${accounts.rows.length === 0 ? "create" : "alter"} role ${role} with login password '${password}'`,
    );
    const databases = await admin.query("select 1 from pg_database where datname = $1", [name]);
    if (databases.rows.length === 0) {
      await admin.query(`create database ${role} owner ${role} template template0 encoding 'UTF8'`);
    }
    await admin.query(`revoke all on database ${role} from public`);
  } finally {
    await admin.end();
  }
}

/** @param {string} name */
function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} manque dans deploy/.env.`);
  return value;
}

async function main() {
  const server = new URL("postgresql://postgres@base:5432");
  server.password = encodeURIComponent(required("POSTGRES_PASSWORD"));

  const { applied } = await installDatabase({
    serverUrl: server.toString(),
    database: "cyberbrief",
    login: "cyberbrief_app",
    password: required("SITE_DATABASE_PASSWORD"),
    privateNetwork: true,
  });
  await installN8nDatabase({
    serverUrl: server.toString(),
    password: required("N8N_DATABASE_PASSWORD"),
  });

  console.log(
    applied.length > 0 ? `${applied.length} migrations appliquées.` : "La base était déjà à jour.",
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`✗ ${error.message}`);
    process.exitCode = 1;
  });
}
