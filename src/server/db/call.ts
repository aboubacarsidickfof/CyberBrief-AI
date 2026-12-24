import { sql } from "kysely";

import type { Database } from "@/types/database";

import type { Tx } from "./access";

type Functions = Database["public"]["Functions"];
type Row<F extends keyof Functions> = Functions[F]["Returns"] extends (infer R)[]
  ? R
  : { result: Functions[F]["Returns"] };

/** Appelle une fonction de la base avec des paramètres nommés, et rend ses lignes. */
export async function callFunction<F extends keyof Functions>(
  tx: Tx,
  name: F,
  args: Functions[F]["Args"],
): Promise<Row<F>[]> {
  const named = Object.entries(args)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => sql`${sql.id(key)} => ${value}`);
  const { rows } = await sql<Row<F>>`
    select * from ${sql.id("public", name)}(${sql.join(named)}) as result`.execute(tx);

  return rows;
}
