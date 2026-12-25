/**
 * CyberBrief AI — garde-fou de la configuration de production.
 *
 * Lancé avant chaque `npm run build`. Sur Vercel en production, une erreur
 * arrête la mise en ligne : la version précédente du site reste en place.
 * Ailleurs, il ne fait rien, sauf avec CHECK_DEPLOYMENT=1.
 *
 * Seuls les noms des variables sont affichés, jamais leurs valeurs.
 */

import { pathToFileURL } from "node:url";

import { isPrivateHost } from "./setup-database.mjs";

/** Services facultatifs : tout renseigner, ou rien. */
const SERVICES = [
  {
    label: "Abonnements (Stripe)",
    names: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRO_PRODUCT_ID"],
  },
  {
    label: "E-mails de compte, alertes et newsletter (Resend)",
    names: ["RESEND_API_KEY", "EMAIL_FROM"],
  },
  {
    label: "Notifications sur l'appareil (VAPID)",
    names: ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"],
  },
];

/** Informations obligatoires des pages légales, voir src/lib/legal/identity.ts. */
const LEGAL = ["LEGAL_NAME", "LEGAL_ADDRESS", "LEGAL_EMAIL", "LEGAL_COUNTRY", "LEGAL_HOST"];

/**
 * @param {string | undefined} value
 * @returns {URL | null}
 */
function parseUrl(value) {
  return value && URL.canParse(value) ? new URL(value) : null;
}

/**
 * @param {Record<string, string | undefined>} env
 * @returns {{ errors: string[]; warnings: string[] }}
 */
export function deploymentIssues(env) {
  /** @type {string[]} */
  const errors = [];
  /** @type {string[]} */
  const warnings = [];
  /** @param {string} name */
  const read = (name) => env[name]?.trim() || undefined;
  /** @param {string} name */
  const isPublicSite = (name) => {
    const url = parseUrl(read(name));
    return url?.protocol === "https:" && !["localhost", "127.0.0.1"].includes(url.hostname);
  };

  const site = parseUrl(read("NEXT_PUBLIC_APP_URL"));
  if (!isPublicSite("NEXT_PUBLIC_APP_URL") || site?.pathname !== "/" || site.search) {
    errors.push(
      "NEXT_PUBLIC_APP_URL doit être l'adresse publique du site, en https:// et sans chemin.",
    );
  }

  const database = parseUrl(read("DATABASE_URL"));
  const isPostgres = ["postgresql:", "postgres:"].includes(database?.protocol ?? "");
  if (read("DATABASE_PRIVATE_NETWORK") === "1") {
    // Serveur personnel : la base n'est joignable que par le réseau de Docker.
    if (!database || !isPostgres || !isPrivateHost(database.hostname)) {
      errors.push(
        "DATABASE_URL doit être l'adresse écrite par deploy/server.sh, sur le réseau privé.",
      );
    }
  } else if (
    !database ||
    !isPostgres ||
    ["", "localhost", "127.0.0.1", "[::1]"].includes(database.hostname) ||
    database.searchParams.get("sslmode") !== "verify-full"
  ) {
    errors.push(
      "DATABASE_URL doit être l'adresse en ligne écrite par db:setup, avec sslmode=verify-full.",
    );
  }
  if (database?.username === "postgres") {
    errors.push("DATABASE_URL utilise le compte administrateur : prenez celui du site.");
  }
  if (read("DATABASE_ADMIN_URL")) {
    errors.push("DATABASE_ADMIN_URL n'a rien à faire en ligne : retirez-la.");
  }
  if ((read("AUTH_SECRET")?.length ?? 0) < 32) {
    errors.push("AUTH_SECRET doit compter au moins 32 caractères.");
  }

  for (const name of Object.keys(env)) {
    if (
      name.startsWith("NEXT_PUBLIC_") &&
      /^(sk_|rk_|sk-|whsec_|re_|postgres(ql)?:)/.test(read(name) ?? "")
    ) {
      errors.push(`${name} contient une clé secrète : elle serait visible par tous.`);
    }
  }

  for (const { label, names } of SERVICES) {
    const missing = names.filter((name) => !read(name));
    if (missing.length === names.length) {
      warnings.push(`${label} : désactivé, aucune clé.`);
    } else if (missing.length > 0) {
      errors.push(`${label} : il manque ${missing.join(", ")}.`);
    }
  }
  if (!read("RESEND_API_KEY")) {
    warnings.push("Sans Resend, inscription et mot de passe oublié sont impossibles.");
  }
  if (/^(sk|rk)_test_/.test(read("STRIPE_SECRET_KEY") ?? "")) {
    warnings.push("Stripe est en mode test : aucun vrai paiement ne sera encaissé.");
  }

  const missingLegal = LEGAL.filter(
    (name) =>
      !read(name) ||
      (name === "LEGAL_EMAIL" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(read(name) ?? "")),
  );
  if (LEGAL.some(read) && missingLegal.length > 0) {
    errors.push(`Pages légales : à compléter ou corriger, ${missingLegal.join(", ")}.`);
  } else if (missingLegal.length > 0) {
    if (/^(sk|rk)_live_/.test(read("STRIPE_SECRET_KEY") ?? "")) {
      errors.push("Vrais paiements activés sans pages légales : renseignez les variables LEGAL_.");
    } else {
      warnings.push("Pages légales absentes : n'ouvrez pas le site au public sans elles.");
    }
  }

  if (read("AI_PROVIDER") === "ollama") {
    if (!isPublicSite("OLLAMA_BASE_URL")) {
      errors.push("AI_PROVIDER=ollama : un Ollama installé sur ton ordinateur est inaccessible.");
    }
  } else if (!read("OPENAI_API_KEY")) {
    warnings.push("Analyses et traductions IA : désactivées, OPENAI_API_KEY absente.");
  }

  const automation = read("AUTOMATION_WEBHOOK_SECRET");
  if (!automation) {
    warnings.push("Automatisation n8n : désactivée, AUTOMATION_WEBHOOK_SECRET absente.");
  } else if (automation.length < 32) {
    errors.push("AUTOMATION_WEBHOOK_SECRET doit compter au moins 32 caractères.");
  }

  return { errors, warnings };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain && (process.env.VERCEL_ENV === "production" || process.env.CHECK_DEPLOYMENT === "1")) {
  const { errors, warnings } = deploymentIssues(process.env);
  for (const warning of warnings) console.log(`• ${warning}`);
  for (const error of errors) console.error(`✗ ${error}`);

  if (errors.length > 0) {
    console.error("Mise en ligne arrêtée : corrigez ces variables, voir docs/MISE-EN-LIGNE.md.");
    process.exit(1);
  }
  console.log("Configuration de production complète.");
}
