import { randomBytes } from "node:crypto";

import pg from "pg";

import { installDatabase } from "../setup-database.mjs";

const SHARED_ROLES = ["anon", "authenticated", "service_role", "cyberbrief_auth"];

/**
 * Installe une base jetable sur le serveur LOCAL de TEST_DATABASE_URL, puis la
 * supprime. Ne retire que ce qu'elle a créé.
 */
export async function withTemporaryDatabase(
  run: (database: { url: string; owner: pg.Client }) => Promise<void>,
): Promise<void> {
  const server = new URL(process.env.TEST_DATABASE_URL ?? "postgresql://absente.invalid");

  if (!["localhost", "127.0.0.1", "[::1]"].includes(server.hostname) || server.search) {
    throw new Error("TEST_DATABASE_URL doit désigner un serveur PostgreSQL local.");
  }

  const at = (name: string) => {
    const url = new URL(server);
    url.pathname = `/${name}`;
    return url.toString();
  };
  const suffix = randomBytes(6).toString("hex");
  const database = `cyberbrief_test_${suffix}`;
  const login = `cyberbrief_test_app_${suffix}`;
  const admin = new pg.Client({ connectionString: at("postgres") });
  await admin.connect();

  const roles = async () =>
    (await admin.query("select rolname from pg_roles")).rows.map((row) => String(row.rolname));
  const before = await roles();
  let owner: pg.Client | undefined;

  try {
    const { url } = await installDatabase({ serverUrl: server.toString(), database, login });
    owner = new pg.Client({ connectionString: at(database) });
    await owner.connect();
    await run({ url: url!, owner });
  } finally {
    await owner?.end();
    await admin.query(`drop database if exists ${database} with (force)`);
    for (const role of await roles()) {
      if (!before.includes(role) && [login, ...SHARED_ROLES].includes(role)) {
        await admin.query(`drop role ${role}`);
      }
    }
    await admin.end();
  }
}
