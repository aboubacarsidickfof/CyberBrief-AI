import "server-only";

import { attempt } from "@/server/db/attempt";
import { toRow } from "@/server/db/json";
import type { Reader } from "@/server/db/reader";

import type { AdminLogWriter } from "./log";

/** `admin_logs` n'est accessible en écriture qu'à `service_role`. */
export function createAdminLogWriter(trusted: Reader): AdminLogWriter {
  return {
    async insertLog(entry) {
      const saved = await attempt("[admin] log insert", () =>
        trusted((tx) =>
          tx
            .insertInto("admin_logs")
            .values(toRow(entry))
            .returning("id")
            .executeTakeFirstOrThrow(),
        ),
      );

      return saved.ok ? saved.value.id : null;
    },

    async markLogFailed(id, entry, outcome) {
      await attempt("[admin] log annotation", () =>
        trusted((tx) =>
          tx
            .updateTable("admin_logs")
            .set(toRow({ metadata: { ...entry.metadata, outcome } }))
            .where("id", "=", id)
            .execute(),
        ),
      );
    },
  };
}
