export type Attempt<T> = { ok: true; value: T } | { ok: false; code?: string; message?: string };

/**
 * Exécute une demande à la base sans jamais lever d'erreur. L'échec est noté
 * avec son code seulement : le message de PostgreSQL peut citer des données.
 * `expected` : code ou message qui fait partie du fonctionnement normal.
 */
export async function attempt<T>(
  label: string,
  work: () => Promise<T>,
  expected?: string,
): Promise<Attempt<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    const { code, message } = error as { code?: string; message?: string };

    if (expected === undefined || (code !== expected && message !== expected)) {
      console.error(`${label} failed`, { code });
    }

    return { ok: false, code, message };
  }
}

/** Valeur déjà prise (`unique_violation`). */
export const ALREADY_EXISTS = "23505";
