import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { sql } from "kysely";
import pg from "pg";

import { createDatabase } from "../src/server/db/access";
import { installDatabase, migrationFiles, withEnvValue } from "./setup-database.mjs";
import { installN8nDatabase } from "./setup-server.mjs";

/**
 * Installation de la base et connexion directe, sur un PostgreSQL jetable.
 *
 * TEST_DATABASE_URL : serveur PostgreSQL LOCAL, compte autorisé à créer des
 * bases. `.env.local` n'est jamais lu.
 */

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean): void {
  if (condition) {
    passed += 1;
  } else {
    failed += 1;
    console.error(`✗ ${name}`);
  }
}

async function codeOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
    return "ok";
  } catch (error) {
    return (error as { code?: string }).code ?? (error as Error).message;
  }
}

// --- Fichier de configuration --------------------------------------------------------

check(
  "adresse ajoutée sans toucher au reste",
  withEnvValue("A=1\r\nDATABASE_URL=\r\nB=2\r\n", "DATABASE_URL", "postgresql://x") ===
    "A=1\r\nDATABASE_URL=postgresql://x\r\nB=2\r\n" &&
    withEnvValue("A=1", "DATABASE_URL", "postgresql://x") === "A=1\nDATABASE_URL=postgresql://x\n",
);

// --- Base jetable ---------------------------------------------------------------------

if (!process.env.TEST_DATABASE_URL) {
  console.error("TEST_DATABASE_URL manquante.");
  process.exit(1);
}

const server = new URL(process.env.TEST_DATABASE_URL);

if (!["localhost", "127.0.0.1", "[::1]"].includes(server.hostname) || server.search) {
  console.error("Refusé : ces tests ne s'exécutent que sur un serveur PostgreSQL local.");
  process.exit(1);
}

const suffix = randomBytes(6).toString("hex");
const database = `cyberbrief_test_${suffix}`;
const foreign = `cyberbrief_autre_${suffix}`;
const login = `cyberbrief_test_app_${suffix}`;
const hosted = `cyberbrief-hebergeur-${suffix}`;
const host = `cyberbrief_test_admin_${suffix}`;
const at = (name: string, base = server) => {
  const url = new URL(base);
  url.pathname = `/${name}`;
  return url.toString();
};
const n8n = `cyberbrief_test_n8n_${suffix}`;
const temporary = mkdtempSync(path.join(tmpdir(), "cyberbrief-"));
const admin = new pg.Client({ connectionString: at("postgres") });
let rolesBefore: string[] = [];
let owner: pg.Client | undefined;
let db: ReturnType<typeof createDatabase> | undefined;

const roles = async () =>
  (await admin.query("select rolname from pg_roles")).rows.map((row) => row.rolname as string);

await admin.connect();

try {
  rolesBefore = await roles();

  // Hébergeur : base déjà créée, compte sans pouvoir sur le serveur. Impossible à
  // essayer si un autre projet de ce serveur a déjà installé les rôles communs.
  if (rolesBefore.includes("service_role")) {
    console.log("Installation chez un hébergeur : non vérifiée, les rôles existent déjà ici.");
  } else {
    await admin.query(`create role ${host} login createdb createrole password 'essai'`);
    const hostUrl = new URL(at(hosted));
    hostUrl.username = host;
    hostUrl.password = "essai";
    const hostAdmin = new pg.Client({ connectionString: at("postgres", hostUrl) });
    await hostAdmin.connect();
    await hostAdmin.query(`create database "${hosted}"`);
    await hostAdmin.end();
    const online = () =>
      installDatabase({ serverUrl: hostUrl.toString(), database: hosted, login, online: true });
    const { url } = await online();
    check(
      "hébergeur : installée sans droit d'administration du serveur, puis à jour",
      (await online()).applied.length === 0,
    );
    const site = createDatabase(url!);
    const seen = await site.asService(async (tx) => {
      const { id } = await tx
        .insertInto("sources")
        .values({ name: "Essai", slug: "essai", kind: "rss", is_active: false })
        .returning("id")
        .executeTakeFirstOrThrow();
      return tx.selectFrom("sources").select("feed_url").where("id", "=", id).execute();
    });
    check("hébergeur : les traitements de confiance lisent et écrivent tout", seen.length === 1);
    check(
      "hébergeur : un visiteur reste limité par les règles",
      (await site.asVisitor((tx) => tx.selectFrom("sources").select("id").execute())).length === 0,
    );
    await site.close();
    const cleaner = new pg.Client({ connectionString: at("postgres", hostUrl) });
    await cleaner.connect();
    await cleaner.query(`drop database "${hosted}" with (force)`);
    for (const role of [login, "anon", "authenticated", "service_role", "cyberbrief_auth"]) {
      await cleaner.query(`drop role ${role}`);
    }
    await cleaner.end();
  }

  // Installation
  const install = (folder?: string) =>
    installDatabase({ serverUrl: server.toString(), database, login, migrations: folder });
  const first = await install();
  const files = migrationFiles();
  check(
    "installation : toutes les migrations appliquées",
    first.applied.length === files.length && files.length > 13,
  );
  check("installation : adresse de l'application fournie", first.url?.includes(login) === true);

  const second = await install();
  check(
    "relance : rien n'est refait, le mot de passe ne change pas",
    second.applied.length === 0 && second.url === null,
  );

  for (const file of files) {
    writeFileSync(path.join(temporary, path.basename(file)), readFileSync(file, "utf8"));
  }
  const changed = path.join(temporary, path.basename(files[3]!));
  writeFileSync(changed, `${readFileSync(changed, "utf8")}\n-- modifiée`);
  check(
    "migration déjà appliquée puis modifiée : refusée",
    /modifiée/.test(await codeOf(() => install(temporary))),
  );
  writeFileSync(changed, readFileSync(files[3]!, "utf8"));
  writeFileSync(
    path.join(temporary, "20991231000000_essai.sql"),
    "create table public.essai (id int); select 1 / 0;",
  );
  check("migration en erreur : signalée", (await codeOf(() => install(temporary))) === "22012");

  await admin.query(`create database ${foreign}`);
  const other = new pg.Client({ connectionString: at(foreign) });
  await other.connect();
  await other.query("create table public.clients (id int)");
  await other.end();
  check(
    "base d'un autre projet : refusée sans y toucher",
    /autre projet/.test(
      await codeOf(() =>
        installDatabase({ serverUrl: server.toString(), database: foreign, login }),
      ),
    ),
  );
  check(
    "serveur distant : refusé",
    /local/.test(
      await codeOf(() =>
        installDatabase({ serverUrl: "postgresql://x@db.exemple.test/", database, login }),
      ),
    ),
  );

  // Serveur personnel : mots de passe choisis d'avance, base de n8n à part.
  const chosen = randomBytes(32).toString("hex");
  const personal = (changes = {}) =>
    installDatabase({
      serverUrl: server.toString(),
      database,
      login,
      password: chosen,
      ...changes,
    });
  const withLogin = (name: string, password: string, target: string) => {
    const url = new URL(at(target));
    url.username = name;
    url.password = password;
    return codeOf(async () => {
      const client = new pg.Client({ connectionString: url.toString() });
      await client.connect();
      await client.query("select 1").finally(() => client.end());
    });
  };
  await personal();
  check(
    "serveur personnel : mot de passe choisi accepté, relance sans effet",
    (await personal()).applied.length === 0 && (await withLogin(login, chosen, database)) === "ok",
  );
  check(
    "serveur personnel : mot de passe faible ou adresse d'internet refusés",
    /invalide/.test(await codeOf(() => personal({ password: "a'; drop" }))) &&
      /local/.test(
        await codeOf(() =>
          personal({ privateNetwork: true, serverUrl: "postgresql://x@db.exemple.test/" }),
        ),
      ),
  );
  const n8nPassword = randomBytes(32).toString("hex");
  const installN8n = () =>
    installN8nDatabase({ serverUrl: server.toString(), password: n8nPassword, name: n8n });
  await installN8n();
  await installN8n();
  check("n8n : sa base est utilisable", (await withLogin(n8n, n8nPassword, n8n)) === "ok");
  check(
    "n8n et site : chacun est refusé dans la base de l'autre",
    (await withLogin(n8n, n8nPassword, database)) === "42501" &&
      (await withLogin(login, chosen, n8n)) === "42501",
  );
  await personal({ password: new URL(first.url!).password });

  owner = new pg.Client({ connectionString: at(database) });
  await owner.connect();
  check(
    "migration en erreur : rien n'est resté",
    (await owner.query("select to_regclass('public.essai') as t")).rows[0].t === null,
  );

  // Compte de l'application
  const account = (
    await owner.query(
      "select rolsuper, rolbypassrls, rolinherit, rolcreatedb, rolcreaterole from pg_roles where rolname = $1",
      [login],
    )
  ).rows[0];
  check(
    "compte de l'application : aucun pouvoir propre",
    Object.values(account).every((value) => value === false),
  );

  const direct = new pg.Client({ connectionString: first.url! });
  await direct.connect();
  check(
    "sans identité choisie : aucune table lisible",
    (await codeOf(() => direct.query("select 1 from public.articles"))) === "42501",
  );
  check(
    "comptes et mots de passe : illisibles",
    (await codeOf(() => direct.query("select 1 from auth.users"))) === "42501",
  );
  await direct.end();

  // Données d'essai
  const users = (
    await owner.query(
      "insert into auth.users (email) values ('a@example.test'), ('b@example.test') returning id",
    )
  ).rows.map((row) => row.id as string);
  const [alice, bob] = users as [string, string];
  await owner.query(`insert into public.sources (name, slug, kind, feed_url)
    values ('Source', 'source', 'rss', 'https://source.example.test')`);

  // Identités
  db = createDatabase(first.url!);
  const base = db;
  const category = await base.asVisitor((tx) =>
    tx.selectFrom("categories").select(["id", "slug"]).orderBy("slug").executeTakeFirstOrThrow(),
  );
  check("visiteur : lit les catégories", category.slug.length > 0);

  const follow = (user: string, target = user) =>
    base.asUser(user, (tx) =>
      tx
        .insertInto("user_favorite_categories")
        .values({ user_id: target, category_id: category.id })
        .execute(),
    );
  await follow(alice);
  check(
    "membre : ne peut pas écrire pour un autre",
    (await codeOf(() => follow(alice, bob))) === "42501",
  );
  const followed = (user: string) =>
    base.asUser(user, (tx) =>
      tx.selectFrom("user_favorite_categories").select("user_id").execute(),
    );
  check(
    "membre : ne voit que ses données",
    (await followed(alice)).length === 1 && (await followed(bob)).length === 0,
  );
  check(
    "membre : analyses réservées illisibles",
    (await codeOf(() =>
      base.asUser(alice, (tx) => tx.selectFrom("articles").select("deep_analysis").execute()),
    )) === "42501",
  );
  check(
    "visiteur : ne lit aucun compte",
    ["ok", "42501"].includes(
      await codeOf(async () => {
        const rows = await base.asVisitor((tx) => tx.selectFrom("profiles").select("id").execute());
        if (rows.length > 0) throw new Error("lisible");
      }),
    ),
  );
  check(
    "service : voit tous les comptes",
    (await base.asService((tx) => tx.selectFrom("profiles").select("id").execute())).length === 2,
  );
  check(
    "identité invalide : refusée avant la base",
    /identifiant/.test(await codeOf(() => followed("x' or true"))),
  );

  const current = () =>
    sql<{ role: string; claims: string | null }>`
      select current_user as role, current_setting('request.jwt.claims', true) as claims`;
  const mixed = await Promise.all(
    Array.from({ length: 60 }, async (_, index) => {
      if (index % 7 === 0) {
        await codeOf(() => follow(alice, bob));
      }
      const user = index % 2 ? alice : bob;
      const row =
        index % 3 === 0
          ? await base.asVisitor(async (tx) => (await current().execute(tx)).rows[0]!)
          : await base.asUser(user, async (tx) => (await current().execute(tx)).rows[0]!);
      return index % 3 === 0
        ? row.role === "anon" && !row.claims
        : row.role === "authenticated" && JSON.parse(row.claims!).sub === user;
    }),
  );
  check("60 demandes simultanées : aucune identité mélangée", mixed.every(Boolean));

  // Valeurs
  const source = await base.asService((tx) =>
    tx.selectFrom("sources").selectAll().executeTakeFirstOrThrow(),
  );
  check(
    "dates : texte ISO, à la microseconde",
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?\+00:00$/.test(source.updated_at),
  );
  const renamed = await base.asService((tx) =>
    tx
      .updateTable("sources")
      .set({ name: "Autre" })
      .where("updated_at", "=", source.updated_at)
      .executeTakeFirst(),
  );
  check("dates : utilisables comme version", renamed.numUpdatedRows === BigInt(1));
  const values = await base.asVisitor(
    async (tx) =>
      (
        await sql<Record<string, unknown>>`
          select 5::bigint as entier, 9.8::numeric as note, array['a','b'] as textes,
            '{"a":1}'::jsonb as objet, array[now()] as dates`.execute(tx)
      ).rows[0]!,
  );
  check(
    "nombres, listes et objets : comme avant",
    values.entier === 5 &&
      values.note === 9.8 &&
      JSON.stringify(values.textes) === '["a","b"]' &&
      JSON.stringify(values.objet) === '{"a":1}',
  );
  check(
    "demande trop longue : interrompue",
    (await codeOf(async () => {
      const slow = createDatabase(first.url!, { timeoutMs: 200 });
      try {
        await slow.asVisitor((tx) => sql`select pg_sleep(3)`.execute(tx));
      } finally {
        await slow.close();
      }
    })) === "57014",
  );
} catch (error) {
  failed += 1;
  console.error(error);
} finally {
  // Seulement ce que ce script a créé.
  await db?.close();
  await owner?.end();
  for (const name of [database, foreign, hosted, n8n]) {
    await admin.query(`drop database if exists "${name}" with (force)`);
  }
  for (const role of await roles()) {
    if (
      !rolesBefore.includes(role) &&
      [login, "anon", "authenticated", "service_role", "cyberbrief_auth", host, n8n].includes(role)
    ) {
      await admin.query(`drop role ${role}`);
    }
  }
  await admin.end();
  rmSync(temporary, { recursive: true });
}

console.log(`${passed}/${passed + failed} contrôles réussis (connexion directe, base jetable)`);
process.exit(failed === 0 ? 0 : 1);
