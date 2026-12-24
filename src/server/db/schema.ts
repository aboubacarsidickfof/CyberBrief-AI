import type { ColumnType } from "kysely";

import type { Database } from "@/types/database";

type Tables = Database["public"]["Tables"];

/** Tables publiques, dans la forme attendue par Kysely. */
export type Schema = {
  [T in keyof Tables]: {
    [C in keyof Tables[T]["Row"]]-?: ColumnType<
      Tables[T]["Row"][C],
      Tables[T]["Row"][C] | undefined,
      Tables[T]["Row"][C] | undefined
    >;
  };
};
