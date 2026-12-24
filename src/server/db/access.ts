import { Kysely, PostgresDialect, sql, type Transaction } from "kysely";
import pg from "pg";

import type { Schema } from "./schema";

/**
 * Accès direct à PostgreSQL. Le compte du site n'a aucun droit propre : chaque
 * demande choisit une identité, le temps d'une transaction, et les règles de la
 * base (RLS) décident de ce qu'elle voit.
 */
export type Tx = Transaction<Schema>;

type Run<T> = (tx: Tx) => Promise<T>;

export type DatabaseAccess = {
  asVisitor: <T>(run: Run<T>) => Promise<T>;
  /** `userId` doit venir d'une session vérifiée, jamais du navigateur. */
  asUser: <T>(userId: string, run: Run<T>) => Promise<T>;
  /** Contourne les règles d'accès : traitements de confiance uniquement. */
  asService: <T>(run: Run<T>) => Promise<T>;
  close: () => Promise<void>;
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const { builtins } = pg.types;

/** Texte et non `Date` : une date sert aussi de version, à la microseconde. */
function readTimestamp(value: string): string {
  return value.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00");
}

const parsers = new Map<number, (value: string) => unknown>([
  [builtins.TIMESTAMPTZ, readTimestamp],
  [builtins.INT8, Number],
  [builtins.NUMERIC, Number],
]);

export function createDatabase(url: string, { timeoutMs = 15_000 } = {}): DatabaseAccess {
  const pool = new pg.Pool({
    connectionString: url,
    max: 10,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    statement_timeout: timeoutMs,
    idle_in_transaction_session_timeout: timeoutMs,
    options: "-c TimeZone=UTC",
    types: {
      getTypeParser: ((oid: number, format?: "text" | "binary") =>
        parsers.get(oid) ??
        pg.types.getTypeParser(oid, format as "text")) as typeof pg.types.getTypeParser,
    },
  });

  // Une connexion au repos coupée par le serveur ne doit pas arrêter le site.
  pool.on("error", () => console.error("[db] idle connection lost"));

  const kysely = new Kysely<Schema>({ dialect: new PostgresDialect({ pool }) });

  function run<T>(role: string, claims: string, work: Run<T>): Promise<T> {
    return kysely.transaction().execute(async (tx) => {
      // `true` : l'identité disparaît avec la transaction.
      await sql`select set_config('request.jwt.claims', ${claims}, true),
        set_config('role', ${role}, true)`.execute(tx);
      return work(tx);
    });
  }

  return {
    asVisitor: (work) => run("anon", "", work),
    asUser: async (userId, work) => {
      if (!UUID.test(userId)) {
        throw new Error("[db] identifiant de membre invalide");
      }

      return run("authenticated", JSON.stringify({ sub: userId, role: "authenticated" }), work);
    },
    asService: (work) => run("service_role", "", work),
    close: () => kysely.destroy(),
  };
}
