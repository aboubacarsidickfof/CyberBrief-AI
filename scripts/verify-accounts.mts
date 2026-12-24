import { createAccounts, type AccountMail } from "../src/server/auth/accounts";
import { createDatabase } from "../src/server/db/access";
import { buildAccountEmail } from "../src/server/email/account-message";
import en from "../src/messages/en.json";
import fr from "../src/messages/fr.json";
import { withTemporaryDatabase } from "./support/temporary-database.mjs";

/**
 * Comptes, sessions et mots de passe, sur un PostgreSQL local jetable
 * (TEST_DATABASE_URL). Aucun e-mail n'est envoyé.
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

const PASSWORD = "Motdepasse2026x";
const NEW_PASSWORD = "Autremotdepasse2026";
const VISITOR = new Headers({ "x-forwarded-for": "203.0.113.7", "user-agent": "Essai" });

/** Ce que le navigateur renverrait après avoir reçu ces cookies. */
function browser(cookies: { name: string; value: string }[]): Headers {
  return new Headers({
    cookie: cookies.map(({ name, value }) => `${name}=${encodeURIComponent(value)}`).join("; "),
  });
}

async function verify(url: string, owner: import("pg").Client): Promise<void> {
  const mails: AccountMail[] = [];
  const accounts = createAccounts({
    databaseUrl: url,
    secret: "secret-de-test-secret-de-test-secret",
    siteUrl: "https://exemple.test",
    deliver: async (mail) => void mails.push(mail),
  });
  const db = createDatabase(url);
  const count = async (table: string) =>
    Number((await owner.query(`select count(*) from ${table}`)).rows[0].count);
  const tokenOf = (mail: AccountMail | undefined) =>
    new URL(mail?.url ?? "https://x.test").searchParams.get("token") ?? "";

  try {
    // Inscription
    const signUp = (email: string, password = PASSWORD) =>
      accounts.signUp({
        email,
        password,
        displayName: "Alice",
        locale: "en",
        returnPath: "/en/auth/callback?next=%2Fen%2Fdashboard",
      });
    await signUp("alice@example.test");
    const row = (await owner.query("select * from auth.users")).rows[0];
    check("inscription : compte non confirmé", row.email_confirmed_at === null);
    check(
      "inscription : profil, rôle et langue créés",
      (
        await owner.query(
          `select p.display_name, p.locale, r.role from public.profiles p
           join public.user_roles r on r.user_id = p.id`,
        )
      ).rows.every(
        (profile) =>
          profile.display_name === "Alice" && profile.locale === "en" && profile.role === "free",
      ) && (await count("public.profiles")) === 1,
    );
    check(
      "inscription : un e-mail de confirmation, vers le site",
      mails.length === 1 &&
        mails[0]!.kind === "confirm" &&
        mails[0]!.locale === "en" &&
        mails[0]!.url.startsWith("https://exemple.test/en/auth/callback?next=%2Fen%2Fdashboard&"),
    );
    const stored = (await owner.query("select password from auth.accounts")).rows[0].password;
    check("mot de passe : jamais en clair", !stored.includes(PASSWORD) && stored.length > 60);

    // Avant confirmation
    const signIn = (email: string, password = PASSWORD) =>
      accounts.signIn({ email, password, returnPath: "/en/auth/callback" }, VISITOR);
    check(
      "connexion avant confirmation : refusée, nouvel e-mail",
      (await signIn("alice@example.test")).status === "unconfirmed" && mails.length === 2,
    );
    check(
      "mauvais mot de passe avant confirmation : ne révèle rien",
      (await signIn("alice@example.test", "faux")).status === "invalid" && mails.length === 2,
    );

    // Confirmation
    check(
      "faux lien : refusé",
      (await accounts.confirmEmail("faux", VISITOR)).status === "invalid",
    );
    const confirmed = await accounts.confirmEmail(tokenOf(mails[0]), VISITOR);
    check(
      "lien de confirmation : compte confirmé et connecté",
      confirmed.status === "ok" &&
        confirmed.cookies.length > 0 &&
        (await owner.query("select 1 from auth.users where email_confirmed_at is not null")).rows
          .length === 1,
    );
    const reused = await accounts.confirmEmail(tokenOf(mails[0]), VISITOR);
    check(
      "lien déjà utilisé : n'ouvre pas de session",
      reused.status === "already" &&
        reused.cookies.length === 0 &&
        (await count("auth.sessions")) === 1,
    );

    // Doublon
    await signUp("alice@example.test", "Pirate-motdepasse1");
    check(
      "adresse déjà inscrite : même réponse, titulaire prévenu, rien de changé",
      (await count("auth.users")) === 1 &&
        mails.at(-1)!.kind === "existing" &&
        !mails.at(-1)!.url.includes("token") &&
        (await signIn("alice@example.test", "Pirate-motdepasse1")).status === "invalid",
    );

    // Connexion
    const session = await signIn("alice@example.test");
    check(
      "compte inconnu et mauvais mot de passe : même réponse",
      (await signIn("alice@example.test", "faux")).status === "invalid" &&
        (await signIn("inconnu@example.test")).status === "invalid",
    );
    if (session.status !== "ok") throw new Error("connexion impossible");
    const cookie = session.cookies[0]!;
    check(
      "cookie de session : illisible par la page, sécurisé, 30 jours",
      cookie.name.startsWith("__Secure-cyberbrief") &&
        cookie.httpOnly === true &&
        cookie.secure === true &&
        cookie.sameSite === "lax" &&
        cookie.path === "/" &&
        cookie.maxAge === 30 * 24 * 3600,
    );
    const alice = browser(session.cookies);
    const read = await accounts.readSession(alice);
    check(
      "session : bonne personne",
      read.session?.email === "alice@example.test" &&
        read.session.userId === row.id &&
        /^[0-9a-f-]{36}$/.test(read.session.sessionId),
    );
    check("sans cookie : personne", (await accounts.readSession(new Headers())).session === null);
    check(
      "cookie modifié : refusé",
      (
        await accounts.readSession(
          browser([
            {
              name: cookie.name,
              value: cookie.value.replace(/^./, (c) => (c === "A" ? "B" : "A")),
            },
          ]),
        )
      ).session === null,
    );

    // Renouvellement
    await owner.query(
      "update auth.sessions set not_after = now() + interval '20 days', updated_at = now() - interval '10 days'",
    );
    check(
      "lecture simple : session non prolongée",
      (await accounts.readSession(alice)).cookies.length === 0,
    );
    check(
      "session ancienne : prolongée",
      (await accounts.readSession(alice, { refresh: true })).cookies[0]?.maxAge ===
        30 * 24 * 3600 &&
        (
          await owner.query(
            "select 1 from auth.sessions where not_after > now() + interval '29 days'",
          )
        ).rows.length === 1,
    );
    await owner.query(
      "update auth.sessions set not_after = now() - interval '1 minute' where id = $1",
      [read.session!.sessionId],
    );
    check("session expirée : refusée", (await accounts.readSession(alice)).session === null);

    // Déconnexion
    const again = await signIn("alice@example.test");
    if (again.status !== "ok") throw new Error("connexion impossible");
    const left = browser(again.cookies);
    const out = await accounts.signOut(left);
    check(
      "déconnexion : session supprimée, cookie effacé",
      (await accounts.readSession(left)).session === null && out[0]?.maxAge === 0,
    );

    // Mot de passe oublié
    const before = mails.length;
    await accounts.requestReset({ email: "inconnu@example.test", returnPath: "/fr/x" });
    check("mot de passe oublié, adresse inconnue : aucun e-mail", mails.length === before);
    await accounts.requestReset({ email: "alice@example.test", returnPath: "/fr/reinit" });
    const reset = tokenOf(mails.at(-1));
    check(
      "mot de passe oublié : lien vers la page du site",
      mails.at(-1)!.kind === "reset" &&
        mails.at(-1)!.url.startsWith("https://exemple.test/fr/reinit?token=") &&
        mails.at(-1)!.locale === "fr",
    );
    check(
      "mot de passe oublié : jeton absent de la base",
      !JSON.stringify((await owner.query("select * from auth.verifications")).rows).includes(reset),
    );
    check(
      "lien : reconnu, faux lien refusé",
      (await accounts.resetEmail(reset)) === "alice@example.test" &&
        (await accounts.resetEmail("faux")) === null,
    );
    check(
      "même mot de passe : refusé, lien encore valable",
      (await accounts.resetPassword(reset, PASSWORD)) === "same_password" &&
        (await accounts.resetEmail(reset)) !== null,
    );
    const open = await signIn("alice@example.test");
    if (open.status !== "ok") throw new Error("connexion impossible");
    const results = await Promise.all([
      accounts.resetPassword(reset, NEW_PASSWORD),
      accounts.resetPassword(reset, NEW_PASSWORD),
    ]);
    check(
      "nouveau mot de passe : lien utilisable une seule fois",
      results.filter((result) => result === "ok").length === 1 &&
        (await accounts.resetPassword(reset, PASSWORD)) === "invalid_token",
    );
    check(
      "nouveau mot de passe : toutes les sessions fermées",
      (await accounts.readSession(browser(open.cookies))).session === null &&
        (await signIn("alice@example.test")).status === "invalid" &&
        (await signIn("alice@example.test", NEW_PASSWORD)).status === "ok",
    );
    await accounts.requestReset({ email: "alice@example.test", returnPath: "/fr/reinit" });
    await owner.query("update auth.verifications set expires_at = now() - interval '1 minute'");
    check(
      "lien expiré : refusé",
      (await accounts.resetEmail(tokenOf(mails.at(-1)))) === null &&
        (await accounts.resetPassword(tokenOf(mails.at(-1)), PASSWORD)) === "invalid_token",
    );

    // Suspension
    await owner.query("update auth.users set banned_until = now() + interval '1 day'");
    check(
      "compte suspendu : sessions fermées, connexion refusée",
      (await count("auth.sessions")) === 0 &&
        (await signIn("alice@example.test", NEW_PASSWORD)).status === "invalid",
    );
    await owner.query("update auth.users set banned_until = null");

    // Confirmation retirée à la main
    await owner.query("update auth.users set email_confirmed_at = null");
    check(
      "confirmation retirée : connexion refusée",
      (await signIn("alice@example.test", NEW_PASSWORD)).status === "unconfirmed",
    );
    await owner.query("update auth.users set email_confirmed_at = now()");
    check(
      "confirmation rendue : connexion possible",
      (await signIn("alice@example.test", NEW_PASSWORD)).status === "ok",
    );

    // Étanchéité
    const denied = async (table: string) => {
      const { sql } = await import("kysely");
      try {
        await db.asService((tx) => sql`select 1 from ${sql.table(table)}`.execute(tx));
        return false;
      } catch (error) {
        return (error as { code?: string }).code === "42501";
      }
    };
    check(
      "mots de passe et sessions : illisibles par le reste du site",
      (await denied("auth.accounts")) &&
        (await denied("auth.sessions")) &&
        (await denied("auth.verifications")),
    );

    // Suppression
    check(
      "vérification du mot de passe avant suppression",
      (await accounts.checkPassword(row.id, NEW_PASSWORD)) &&
        !(await accounts.checkPassword(row.id, PASSWORD)),
    );
    await owner.query(
      "insert into public.newsletter_subscribers (email, status) values ('alice@example.test', 'confirmed')",
    );
    await signIn("alice@example.test", NEW_PASSWORD);
    await accounts.deleteUser(row.id);
    let traces = 0;
    for (const table of [
      "auth.users",
      "auth.accounts",
      "auth.sessions",
      "public.profiles",
      "public.user_roles",
      "public.newsletter_subscribers",
    ]) {
      traces += await count(table);
    }
    check("suppression : plus aucune trace", traces === 0);
  } finally {
    await accounts.close();
    await db.close();
  }
}

// --- E-mails --------------------------------------------------------------------------

for (const locale of ["fr", "en"] as const) {
  for (const kind of ["confirm", "reset", "existing"] as const) {
    const mail = buildAccountEmail(
      { kind, to: "a@example.test", locale, url: "https://exemple.test/x?token=a&b=<c>" },
      { fr, en },
    );
    check(
      `e-mail ${kind} (${locale}) : lien, texte et sujet`,
      mail.to === "a@example.test" &&
        mail.subject.length > 5 &&
        mail.text.includes("https://exemple.test/x?token=a&b=<c>") &&
        mail.html.includes("token=a&amp;b=&lt;c&gt;"),
    );
  }
}

try {
  await withTemporaryDatabase(({ url, owner }) => verify(url, owner));
} catch (error) {
  failed += 1;
  console.error(error);
}

console.log(`${passed}/${passed + failed} contrôles réussis (comptes, base jetable)`);
process.exit(failed === 0 ? 0 : 1);
