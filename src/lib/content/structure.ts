/**
 * Lecture défensive des champs `jsonb` (références, glossaire, produits
 * concernés, correctifs, sources officielles).
 *
 * Les producteurs de ces champs (ingestion n8n, administration) arrivent aux
 * phases suivantes : on accepte donc des formes simples et stables, sans
 * jamais faire confiance au contenu. Seuls les textes et les URL `https:`
 * valides sont conservés ; tout le reste est ignoré.
 */

export type LinkItem = {
  label: string;
  url: string;
};

export type GlossaryEntry = {
  term: string;
  definition: string;
};

const MAX_LIST_ITEMS = 50;
const MAX_TEXT_LENGTH = 4000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanText(value: unknown, maxLength = MAX_TEXT_LENGTH): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const cleaned = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();

  if (!cleaned) {
    return null;
  }

  return cleaned.slice(0, maxLength);
}

function readFirstText(
  record: Record<string, unknown>,
  keys: readonly string[],
  maxLength?: number,
): string | null {
  for (const key of keys) {
    const value = cleanText(record[key], maxLength);

    if (value) {
      return value;
    }
  }

  return null;
}

/**
 * Retourne une URL `https:` absolue et sûre, ou `null`.
 * Refuse les autres protocoles, les identifiants intégrés et les valeurs trop longues.
 */
export function safeHttpsUrl(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  if (trimmed.length === 0 || trimmed.length > 2048) {
    return null;
  }

  try {
    const url = new URL(trimmed);

    if (url.protocol !== "https:" || !url.hostname) {
      return null;
    }

    if (url.username || url.password) {
      return null;
    }

    return url.toString();
  } catch {
    return null;
  }
}

/** Liste de chaînes non vides (dédupliquées, plafonnée). */
export function toStringList(value: unknown, maxItems = MAX_LIST_ITEMS): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const seen = new Set<string>();
  const items: string[] = [];

  for (const entry of value) {
    const text = cleanText(entry);

    if (!text || seen.has(text)) {
      continue;
    }

    seen.add(text);
    items.push(text);

    if (items.length >= maxItems) {
      break;
    }
  }

  return items;
}

/**
 * Liste de liens externes : accepte une chaîne URL ou un objet
 * `{ label | title | name, url | href | link }`. Les URL non `https:` sont ignorées.
 */
export function toLinkList(value: unknown, maxItems = 30): LinkItem[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const seen = new Set<string>();
  const links: LinkItem[] = [];

  for (const entry of value) {
    let label: string | null = null;
    let rawUrl: unknown = entry;

    if (isRecord(entry)) {
      label = readFirstText(entry, ["label", "title", "name", "source", "publisher"], 300);
      rawUrl = entry.url ?? entry.href ?? entry.link;
    }

    const url = safeHttpsUrl(rawUrl);

    if (!url || seen.has(url)) {
      continue;
    }

    seen.add(url);
    links.push({ label: label ?? url, url });

    if (links.length >= maxItems) {
      break;
    }
  }

  return links;
}

/**
 * Glossaire : objets `{ term | name | key, definition | description | text }`.
 * Les entrées incomplètes sont ignorées.
 */
export function toGlossary(value: unknown, maxItems = 40): GlossaryEntry[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const seen = new Set<string>();
  const entries: GlossaryEntry[] = [];

  for (const entry of value) {
    if (!isRecord(entry)) {
      continue;
    }

    const term = readFirstText(entry, ["term", "name", "key", "word"], 160);
    const definition = readFirstText(entry, ["definition", "description", "text", "meaning"], 1000);

    if (!term || !definition) {
      continue;
    }

    const dedupeKey = term.toLowerCase();

    if (seen.has(dedupeKey)) {
      continue;
    }

    seen.add(dedupeKey);
    entries.push({ term, definition });

    if (entries.length >= maxItems) {
      break;
    }
  }

  return entries;
}

/**
 * Produits concernés (liste `affected_products` des vulnérabilités) :
 * accepte une chaîne ou un objet `{ vendor, product, versions }`.
 */
export function toAffectedProducts(value: unknown, maxItems = 50): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const seen = new Set<string>();
  const products: string[] = [];

  for (const entry of value) {
    let text: string | null = null;

    if (typeof entry === "string") {
      text = cleanText(entry, 300);
    } else if (isRecord(entry)) {
      const vendor = readFirstText(entry, ["vendor", "manufacturer", "publisher"], 160);
      const product = readFirstText(entry, ["product", "name", "software", "component"], 200);
      const base = [vendor, product]
        .filter((part, index, parts) => part && parts.indexOf(part) === index)
        .join(" / ");

      const versionsValue = entry.versions ?? entry.version;
      const versions = Array.isArray(versionsValue)
        ? versionsValue
            .map((item) => cleanText(item, 80))
            .filter(Boolean)
            .join(", ")
        : cleanText(versionsValue, 160);

      if (base && versions) {
        text = `${base} (${versions})`;
      } else {
        text = base || null;
      }

      if (!text) {
        const cpe = readFirstText(entry, ["cpe", "identifier"], 300);
        text = cpe;
      }
    }

    if (!text || seen.has(text)) {
      continue;
    }

    seen.add(text);
    products.push(text);

    if (products.length >= maxItems) {
      break;
    }
  }

  return products;
}

/** Score CVSS numérique valide (0 à 10), ou `null`. */
export function toCvssScore(value: unknown): number | null {
  const numeric = typeof value === "number" ? value : Number(value);

  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 10) {
    return null;
  }

  return Math.round(numeric * 10) / 10;
}

/** Estime le temps de lecture (200 mots/minute) à partir des textes fournis. */
export function estimateReadingMinutes(
  texts: readonly (string | null | undefined)[],
): number | null {
  let words = 0;

  for (const text of texts) {
    if (!text) {
      continue;
    }

    const matches = text.trim().match(/\S+/g);
    words += matches ? matches.length : 0;
  }

  if (words === 0) {
    return null;
  }

  return Math.max(1, Math.ceil(words / 200));
}
