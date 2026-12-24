import { legalDocument, LEGAL_PAGES, type LegalServices } from "../src/lib/legal/documents";
import { readLegalIdentity } from "../src/lib/legal/identity";
import { canonicalContentPath, contentPath, switchLocalePath } from "../src/lib/content/paths";
import { buildSitemap } from "../src/lib/sitemap";

/**
 * Vérification des pages légales, sans réseau : publication seulement quand
 * l'éditeur est renseigné, et textes qui suivent les services actifs.
 *
 * Exécution : npm run verify:legal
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

const LOCALES = ["fr", "en"] as const;
const COMPLETE = {
  LEGAL_NAME: "Éditeur Exemple",
  LEGAL_ADDRESS: "1 rue Exemple, Ville",
  LEGAL_EMAIL: "contact@exemple.test",
  LEGAL_COUNTRY: "Pays Exemple",
  LEGAL_HOST: "Hébergeur Exemple, 2 rue Exemple",
};
const ALL: LegalServices = { payments: true, emails: true, push: true };
const NONE: LegalServices = { payments: false, emails: false, push: false };

// --- Identité ----------------------------------------------------------------------

check("identité complète acceptée", readLegalIdentity(COMPLETE).missing.length === 0);
check(
  "chaque information obligatoire absente ou vide est signalée",
  Object.keys(COMPLETE).every((name) =>
    [undefined, "  "].every((value) => {
      const { missing } = readLegalIdentity({ ...COMPLETE, [name]: value });
      return missing.length === 1 && missing[0] === name;
    }),
  ),
);
check(
  "adresse e-mail invalide refusée",
  readLegalIdentity({ ...COMPLETE, LEGAL_EMAIL: "contact" }).missing.includes("LEGAL_EMAIL"),
);
check(
  "directeur de la publication : l'éditeur par défaut",
  readLegalIdentity(COMPLETE).identity.director === "Éditeur Exemple" &&
    readLegalIdentity({ ...COMPLETE, LEGAL_DIRECTOR: "Autre" }).identity.director === "Autre",
);

// --- Textes ------------------------------------------------------------------------

const complete = readLegalIdentity(COMPLETE).identity;
const text = (
  page: (typeof LEGAL_PAGES)[number],
  locale: (typeof LOCALES)[number],
  services = ALL,
  identity = complete,
) => JSON.stringify(legalDocument(page, locale, identity, services));

check(
  "aucun emplacement à compléter quand l'éditeur est renseigné",
  LEGAL_PAGES.every((page) =>
    LOCALES.every((locale) => !/à compléter|to be completed|undefined/.test(text(page, locale))),
  ),
);
check(
  "emplacements visibles dans le brouillon, sans valeur inventée",
  text("legalNotice", "fr", ALL, readLegalIdentity({}).identity).includes("[à compléter") &&
    text("legalNotice", "en", ALL, readLegalIdentity({}).identity).includes("[à compléter"),
);
check(
  "mentions légales : éditeur, adresse, contact et hébergeur",
  LOCALES.every((locale) =>
    [COMPLETE.LEGAL_NAME, COMPLETE.LEGAL_ADDRESS, COMPLETE.LEGAL_EMAIL, COMPLETE.LEGAL_HOST].every(
      (value) => text("legalNotice", locale).includes(value),
    ),
  ),
);
check(
  "les deux langues ont les mêmes parties",
  LEGAL_PAGES.every((page) =>
    [ALL, NONE].every((services) => {
      const [fr, en] = LOCALES.map((locale) =>
        legalDocument(page, locale, complete, services).map(({ id, blocks }) => [
          id,
          blocks.map((block) => (Array.isArray(block) ? block.length : 0)),
        ]),
      );
      return JSON.stringify(fr) === JSON.stringify(en);
    }),
  ),
);
check(
  "services facultatifs cités seulement s'ils sont actifs",
  LOCALES.every(
    (locale) =>
      /Stripe/.test(text("privacy", locale)) &&
      /Resend/.test(text("privacy", locale)) &&
      !/Stripe|Resend|newsletter/i.test(text("privacy", locale, NONE)) &&
      !/Stripe/.test(text("terms", locale, NONE)),
  ),
);
check(
  "conditions de vente présentes seulement si l'abonnement est ouvert",
  legalDocument("terms", "fr", complete, ALL).some(({ id }) => id === "withdrawal") &&
    !legalDocument("terms", "fr", complete, NONE).some(({ id }) => id === "withdrawal"),
);
check(
  "médiateur cité seulement s'il est renseigné",
  !text("terms", "fr").includes("Médiateur") &&
    text(
      "terms",
      "fr",
      ALL,
      readLegalIdentity({ ...COMPLETE, LEGAL_MEDIATOR: "Médiateur Exemple" }).identity,
    ).includes("Médiateur Exemple"),
);
check(
  "durées de conservation conformes au code",
  ["90 jours", "30 jours", "7 jours", "24 heures", "un an"].every((value) =>
    text("privacy", "fr").includes(value),
  ),
);

// --- Adresses ----------------------------------------------------------------------

check(
  "adresses propres à chaque langue",
  contentPath("fr", "legalNotice") === "/fr/mentions-legales" &&
    contentPath("en", "privacy") === "/en/privacy" &&
    contentPath("fr", "terms") === "/fr/conditions" &&
    canonicalContentPath("en", "/en/mentions-legales") === "/en/legal-notice",
);
check(
  "changer de langue garde la page",
  LEGAL_PAGES.every(
    (page) =>
      switchLocalePath(contentPath("fr", page), "en") === contentPath("en", page) &&
      switchLocalePath(contentPath("en", page), "fr") === contentPath("fr", page),
  ),
);
{
  const empty = { articles: [], categories: [], vulnerabilities: [] };
  const urls = (withLegal: boolean) =>
    buildSitemap("https://exemple.test", empty, withLegal).map(({ url }) => url);
  check(
    "plan du site : pages légales seulement si elles sont publiées",
    urls(true).includes("https://exemple.test/fr/confidentialite") &&
      !urls(false).some((url) => /confidentialite|privacy|terms|legal/.test(url)),
  );
}

console.log(`${passed}/${passed + failed} contrôles réussis (pages légales, aucun réseau)`);
process.exit(failed === 0 ? 0 : 1);
