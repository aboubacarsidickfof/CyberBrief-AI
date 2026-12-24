/** Colonnes `jsonb` : sans cette liste, une liste JavaScript partirait en tableau SQL. */
const JSON_COLUMNS = new Set([
  "content",
  "error_details",
  "glossary",
  "metadata",
  "raw_payload",
  "reference_links",
]);

/** Prépare une ligne à écrire. À utiliser dès qu'elle contient du `jsonb`. */
export function toRow<R extends object>(row: R): R {
  return Object.fromEntries(
    Object.entries(row).map(([name, value]) => [
      name,
      JSON_COLUMNS.has(name) && value !== null && value !== undefined
        ? JSON.stringify(value)
        : value,
    ]),
  ) as R;
}
