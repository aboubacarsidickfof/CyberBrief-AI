/**
 * CyberBrief AI — installe ou met à jour la base PostgreSQL.
 *
 *   npm run db:setup                  serveur local, port 5432
 *   npm run db:setup -- --port 5433   autre serveur local
 *   npm run db:setup -- --online      base déjà créée chez un hébergeur
 *
 * Demande le mot de passe administrateur de PostgreSQL sans l'afficher ni le
 * garder. Crée la base `cyberbrief`, un compte réservé au site, puis applique
 * les migrations manquantes. L'adresse de ce compte est écrite dans
 * `.env.local`. Relancer la commande ne refait que ce qui manque.
 *
 * En ligne, elle demande l'adresse administrateur donnée par l'hébergeur et
 * écrit les réglages du site dans `.env.en-ligne`, que Next.js ne lit pas.
 */

import { createHash, randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { emitKeypressEvents } from "node:readline";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

import pg from "pg";

const FOLDERS = ["database"];
const ENV_FILE = ".env.local";
const ONLINE_FILE = ".env.en-ligne";
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
const NAME = /^[a-z][a-z0-9_]{0,62}$/;

/**
 * Nom donné par Docker sur son réseau privé : sans point, donc jamais une
 * adresse d'internet.
 *
 * @param {string} hostname
 */
export function isPrivateHost(hostname) {
  return NAME.test(hostname) && hostname !== "localhost";
}

/** @param {string} password */
export function checkServerPassword(password) {
  if (!/^[0-9a-f]{64}$/.test(password)) {
    throw new Error("Mot de passe de base invalide : 64 caractères de 0 à 9 et de a à f.");
  }
}

/**
 * @param {string} [folder] Dossier unique, pour les tests.
 * @returns {string[]}
 */
export function migrationFiles(folder) {
  return (folder ? [folder] : FOLDERS).flatMap((directory) =>
    readdirSync(directory)
      .filter((file) => file.endsWith(".sql"))
      .sort()
      .map((file) => path.join(directory, file)),
  );
}

/**
 * Remplace ou ajoute une variable, sans toucher au reste du fichier.
 *
 * @param {string} text
 * @param {string} name
 * @param {string} value
 * @returns {string}
 */
export function withEnvValue(text, name, value) {
  const line = new RegExp(`^${name}=[^\\r\\n]*`, "m");

  if (line.test(text)) {
    return text.replace(line, () => `${name}=${value}`);
  }

  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  const separator = text === "" || text.endsWith("\n") ? "" : newline;
  return `${text}${separator}${name}=${value}${newline}`;
}

/** @param {pg.Client} client */
async function ensureAccessRoles(client) {
  for (const role of ["anon", "authenticated", "service_role", "cyberbrief_auth"]) {
    const { rows } = await client.query(
      "select rolsuper, rolbypassrls, rolcanlogin from pg_roles where rolname = $1",
      [role],
    );

    if (rows.length === 0) {
      await client.query(`create role ${role} nologin`);
    } else if (
      rows[0].rolsuper ||
      rows[0].rolcanlogin ||
      (rows[0].rolbypassrls && role !== "service_role")
    ) {
      throw new Error(
        `Le rôle « ${role} » existe déjà avec d'autres droits, sans doute pour un autre projet. Rien n'a été modifié.`,
      );
    }
  }
}

/**
 * @param {pg.Client} client
 * @param {string[]} files
 * @returns {Promise<string[]>}
 */
async function applyMigrations(client, files) {
  // Deux installations en même temps passent l'une après l'autre.
  await client.query("select pg_advisory_lock(hashtext('cyberbrief-migrations'))");

  const { rows: known } = await client.query(
    "select to_regclass('internal.migrations') is not null as installed",
  );

  if (!known[0].installed) {
    const { rows } = await client.query(`
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'v', 'm', 'p', 'S')
        and n.nspname not like 'pg\\_%' and n.nspname <> 'information_schema'
      limit 1`);

    if (rows.length > 0) {
      throw new Error(
        "Cette base contient déjà les tables d'un autre projet. Rien n'a été modifié.",
      );
    }

    await client.query(`
      create schema internal;
      create table internal.migrations (
        name text primary key,
        checksum text not null,
        applied_at timestamptz not null default now()
      )`);
  }

  const { rows } = await client.query("select name, checksum from internal.migrations");
  const done = new Map(rows.map((row) => [row.name, row.checksum]));
  const applied = [];

  for (const file of files) {
    const name = path.basename(file, ".sql");
    const text = readFileSync(file, "utf8").replaceAll("\r\n", "\n");
    const checksum = createHash("sha256").update(text).digest("hex");

    if (done.has(name)) {
      if (done.get(name) !== checksum) {
        throw new Error(
          `La migration « ${name} » a été modifiée après son application. Ajoutez plutôt une nouvelle migration.`,
        );
      }
      continue;
    }

    await client.query("begin");
    try {
      await client.query(text);
      await client.query("insert into internal.migrations (name, checksum) values ($1, $2)", [
        name,
        checksum,
      ]);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      if (error instanceof Error) error.message = `Migration « ${name} » : ${error.message}`;
      throw error;
    }
    applied.push(name);
  }

  return applied;
}

/**
 * @param {{ serverUrl: string; database: string; login: string; migrations?: string; newPassword?: boolean; online?: boolean; password?: string; privateNetwork?: boolean }} options
 * `online` : la base existe déjà chez un hébergeur. `password` : mot de passe
 * choisi d'avance pour le compte du site. `privateNetwork` : serveur joint par
 * le réseau privé de Docker.
 * @returns {Promise<{ applied: string[]; url: string | null }>} `url` : adresse
 * de l'application, seulement si son mot de passe vient d'être créé.
 */
export async function installDatabase({
  serverUrl,
  database,
  login,
  migrations,
  newPassword,
  online = false,
  password: chosenPassword,
  privateNetwork = false,
}) {
  const server = new URL(serverUrl);

  if (chosenPassword !== undefined) checkServerPassword(chosenPassword);
  if (
    !LOCAL_HOSTS.includes(server.hostname) &&
    !(privateNetwork && isPrivateHost(server.hostname))
  ) {
    if (!online) {
      throw new Error("Cette commande n'accepte qu'un serveur PostgreSQL local.");
    }
    // Chiffrement et identité du serveur toujours vérifiés.
    server.searchParams.set("sslmode", "verify-full");
  }
  if ((!online && !NAME.test(database)) || database === "" || !NAME.test(login)) {
    throw new Error("Nom de base ou de compte invalide.");
  }

  /** @param {string} name */
  const connect = async (name) => {
    const url = new URL(server);
    url.pathname = `/${name}`;
    const client = new pg.Client({ connectionString: url.toString() });
    await client.connect();
    return client;
  };

  if (!online) {
    const admin = await connect("postgres");
    try {
      const { rows } = await admin.query("select 1 from pg_database where datname = $1", [
        database,
      ]);
      if (rows.length === 0) {
        await admin.query(`create database ${database} template template0 encoding 'UTF8'`);
      }
    } finally {
      await admin.end();
    }
  }

  const owner = await connect(database);

  try {
    await ensureAccessRoles(owner);
    const applied = await applyMigrations(owner, migrationFiles(migrations));

    // Sans héritage : ce compte ne peut rien faire avant d'avoir choisi une identité.
    const { rows: accounts } = await owner.query("select 1 from pg_roles where rolname = $1", [
      login,
    ]);
    let url = null;

    if (accounts.length === 0 || newPassword || chosenPassword) {
      const password = chosenPassword ?? randomBytes(32).toString("hex");
      await owner.query(
        `${accounts.length === 0 ? "create" : "alter"} role ${login} with login noinherit password '${password}'`,
      );
      const address = new URL(server);
      address.username = login;
      address.password = password;
      address.pathname = `/${database}`;
      url = address.toString();
    }

    const quoted = owner.escapeIdentifier(database);
    await owner.query(`
      grant anon, authenticated, service_role, cyberbrief_auth to ${login};
      revoke all on database ${quoted} from public;
      grant connect on database ${quoted} to ${login}`);

    return { applied, url };
  } finally {
    await owner.end();
  }
}

/**
 * Lit un mot de passe au clavier sans l'afficher.
 *
 * @param {string} question
 * @returns {Promise<string>}
 */
function askSecret(question) {
  return new Promise((resolve) => {
    process.stdout.write(question);
    emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    let value = "";

    /** @param {string | undefined} text @param {{ name?: string; ctrl?: boolean }} key */
    const onKey = (text, key) => {
      if (key.ctrl && key.name === "c") {
        process.stdout.write("\n");
        process.exit(130);
      } else if (key.name === "return" || key.name === "enter") {
        process.stdin.off("keypress", onKey);
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdout.write("\n");
        resolve(value);
      } else if (key.name === "backspace") {
        value = value.slice(0, -1);
      } else if (text && !key.ctrl) {
        value += text;
      }
    };
    process.stdin.on("keypress", onKey);
  });
}

/** @param {boolean} newPassword */
async function installOnline(newPassword) {
  console.log("Collez l'adresse administrateur « directe » (sans pooler) de la base.");
  const address = await askSecret("postgresql://… (invisible) : ");
  if (!/^postgres(ql)?:\/\//.test(address) || !URL.canParse(address)) {
    throw new Error("Adresse invalide : elle commence par postgresql://.");
  }
  const server = new URL(address);
  console.log(`Serveur ${server.hostname}, base ${decodeURIComponent(server.pathname.slice(1))}.`);

  const { applied, url } = await installDatabase({
    serverUrl: address,
    database: decodeURIComponent(server.pathname.slice(1)),
    login: "cyberbrief_app",
    newPassword,
    online: true,
  });

  if (url) {
    let text = existsSync(ONLINE_FILE) ? readFileSync(ONLINE_FILE, "utf8") : "";
    text = withEnvValue(text, "DATABASE_URL", url);
    if (!newPassword && !/^AUTH_SECRET=\S/m.test(text)) {
      text = withEnvValue(text, "AUTH_SECRET", randomBytes(32).toString("base64url"));
    }
    writeFileSync(ONLINE_FILE, text, { mode: 0o600 });
    console.log(`Réglages écrits dans ${ONLINE_FILE} : à copier chez l'hébergeur du site.`);
  } else {
    console.log("Le compte du site existe déjà : son mot de passe n'a pas changé.");
  }

  console.log(
    applied.length > 0 ? `${applied.length} migrations appliquées.` : "La base était déjà à jour.",
  );
}

async function main() {
  const { values } = parseArgs({
    options: {
      port: { type: "string", default: "5432" },
      user: { type: "string", default: "postgres" },
      online: { type: "boolean", default: false },
      "new-password": { type: "boolean", default: false },
    },
  });

  if (!process.stdin.isTTY) {
    throw new Error("Lancez cette commande dans un terminal : elle demande un mot de passe.");
  }
  if (values.online) {
    return installOnline(values["new-password"]);
  }

  const server = new URL("postgresql://127.0.0.1");
  server.port = values.port;
  server.username = values.user;

  console.log(`Serveur PostgreSQL local, port ${values.port}, compte ${values.user}.`);
  server.password = encodeURIComponent(await askSecret("Mot de passe (invisible) : "));

  let text = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8") : "";
  const { applied, url } = await installDatabase({
    serverUrl: server.toString(),
    database: "cyberbrief",
    login: "cyberbrief_app",
    // Adresse perdue ou jamais écrite : un nouveau mot de passe est nécessaire.
    newPassword: values["new-password"] || !/^DATABASE_URL=\S/m.test(text),
  });

  if (url) {
    text = withEnvValue(text, "DATABASE_URL", url);
    writeFileSync(ENV_FILE, text);
    console.log("Adresse de la base enregistrée dans .env.local.");
  }

  // Le changer déconnecterait tout le monde : une valeur présente est gardée.
  if (!/^AUTH_SECRET=\S/m.test(text)) {
    writeFileSync(
      ENV_FILE,
      withEnvValue(text, "AUTH_SECRET", randomBytes(32).toString("base64url")),
    );
    console.log("Clé des sessions créée dans .env.local.");
  }

  console.log(
    applied.length > 0 ? `${applied.length} migrations appliquées.` : "La base était déjà à jour.",
  );
  console.log("La base cyberbrief est prête.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    const messages = {
      "28P01": "Mot de passe refusé par PostgreSQL.",
      ECONNREFUSED: "Aucun serveur PostgreSQL ne répond sur ce port.",
    };
    console.error(`✗ ${messages[error.code] ?? error.message}`);
    process.exitCode = 1;
  });
}
