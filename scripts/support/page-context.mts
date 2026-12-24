import * as nodeModule from "node:module";

/**
 * Permet d'exécuter hors de Next.js les vraies lectures et écritures du site.
 * Seule la session est remplacée : `visitAs()` choisit qui consulte la page.
 * À importer avant tout module de `src/server`.
 */

const visitor = globalThis as { essaiVisiteur?: string | null };

/** `null` : personne n'est connecté. */
export function visitAs(userId: string | null): void {
  visitor.essaiVisiteur = userId;
}

const STUBS = new Map(
  Object.entries({
    "server-only": "../../node_modules/server-only/empty.js",
    "next/cache": "./stubs/next-cache.cts",
    "@/server/db/reader": "./stubs/reader.cts",
  }).map(([name, file]) => [name, new URL(file, import.meta.url).href]),
);

type Resolved = { url: string; format?: string; shortCircuit?: boolean };
type NextResolve = (specifier: string, context: unknown) => Resolved;

// Absent des types installés, qui suivent Node 20 ; présent depuis Node 22.15.
const { registerHooks } = nodeModule as unknown as {
  registerHooks: (hooks: {
    resolve: (specifier: string, context: unknown, next: NextResolve) => Resolved;
  }) => void;
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    const url = STUBS.get(specifier);
    return url ? { url, format: "commonjs", shortCircuit: true } : nextResolve(specifier, context);
  },
});
