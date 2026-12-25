/**
 * CyberBrief AI — recherche de clés secrètes dans tout l'historique Git.
 *
 * Un secret supprimé d'un fichier reste lisible dans les anciens commits :
 * toutes les lignes ajoutées un jour, sur toutes les branches, sont relues.
 * Le résultat ne montre que le début de chaque valeur.
 *
 * Si une vraie clé apparaît : la révoquer chez le fournisseur d'abord.
 */

import { execFileSync } from "node:child_process";

const PATTERNS = {
  "OpenAI / Anthropic": /\bsk-[A-Za-z0-9_-]{20,}/g,
  Stripe: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/g,
  "Webhook Stripe": /\bwhsec_[A-Za-z0-9+/=]{20,}/g,
  Resend: /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/g,
  "Supabase secrète": /\bsb_secret_[A-Za-z0-9_-]{16,}/g,
  JWT: /\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}/g,
  GitHub: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/g,
  AWS: /\bAKIA[0-9A-Z]{16}\b/g,
  "Clé privée": /-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
  // Un simple nom de variable (`$motdepasse`) n'est pas un mot de passe.
  "Base de données":
    /\bpostgres(?:ql)?:\/\/[^:\s"'`]+:(?!\$(?:\w+|\{\w+\})@)[^@\s"'`]{4,}@(?!localhost|127\.0\.0\.1)[^\s"'`]+/g,
  "Variable secrète":
    /\b[A-Z0-9_]*(?:SECRET|PRIVATE_KEY|API_KEY|PASSWORD|TOKEN)[A-Z0-9_]*=["']?[A-Za-z0-9_/+=-]{16,}/g,
};

// Valeurs factices des tests, à compléter seulement après vérification.
const ALLOWED = new Set(["sk-secret-test-key-12345678"]);

function findSecrets(line) {
  return Object.entries(PATTERNS).flatMap(([kind, pattern]) =>
    [...line.matchAll(pattern)]
      .map(([value]) => value)
      .filter((value) => !ALLOWED.has(value))
      .map((value) => ({ kind, value })),
  );
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1024 ** 3 });

if (git("rev-parse", "--is-shallow-repository").trim() === "true") {
  console.error("Historique incomplet : récupérez-le avec `git fetch --unshallow`.");
  process.exit(1);
}

const found = new Map();
let commits = 0;
let commit = "";
let file = "";
const history = git(
  "log",
  "--all",
  "-p",
  "--no-ext-diff",
  "--no-textconv",
  "--no-color",
  "--diff-merges=first-parent",
  "--src-prefix=a/",
  "--dst-prefix=b/",
  "--format=commit %h",
);
for (const line of history.split("\n")) {
  if (line.startsWith("commit ")) {
    commit = line.slice(7).trim();
    commits += 1;
  } else if (line.startsWith("+++ ")) {
    file = line.slice(6).trim();
    if (/(^|\/)\.env(?!\.example$)/.test(file)) {
      found.set(`${file}`, `${commit}  ${file}  fichier de configuration privé`);
    }
  } else if (line.startsWith("+")) {
    for (const { kind, value } of findSecrets(line)) {
      // Du plus récent au plus ancien : le premier commit fautif reste affiché.
      found.set(`${file} ${value}`, `${commit}  ${file}  ${kind} : ${value.slice(0, 8)}…`);
    }
  }
}

for (const entry of found.values()) console.error(`✗ ${entry}`);
console.log(`${commits} commits relus, ${found.size} secret(s) trouvé(s)`);
if (found.size > 0) process.exitCode = 1;
