import "server-only";

import { createHash } from "node:crypto";

import { cookies, headers } from "next/headers";
import { after } from "next/server";

import { getServerEnv } from "@/lib/env.server";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { getSiteUrl } from "@/lib/site";
import { buildAccountEmail } from "@/server/email/account-message";
import { createEmailSender, isEmailConfigured } from "@/server/email/resend";
import { allowAccountMail } from "@/server/security/limits";

import { createAccounts, type AccountMail, type Accounts, type SessionCookie } from "./accounts";

const MIN_SECRET_LENGTH = 32;

/** Conservé entre deux rechargements en développement, comme la base. */
const shared = globalThis as { cyberbriefAccounts?: { key: string; accounts: Accounts } };

const isProduction = () => getServerEnv().NODE_ENV === "production";

async function deliver(mail: AccountMail): Promise<void> {
  // Le mot de passe oublié a déjà sa propre limite.
  if (mail.kind !== "reset" && !(await allowAccountMail(mail.to))) {
    return;
  }

  const send = createEmailSender();

  if (!send) {
    if (!isProduction()) {
      console.info(
        `\n[e-mail non envoyé : Resend n'est pas configuré]\n${mail.kind} → ${mail.url}\n`,
      );
    }
    return;
  }

  const message = buildAccountEmail(mail, { fr: getDictionary("fr"), en: getDictionary("en") });
  const id = createHash("sha256").update(`${mail.kind}:${mail.to}:${mail.url}:${Date.now()}`);
  const { outcome, reason } = await send(message, `account-${id.digest("hex")}`);

  if (outcome !== "sent") {
    console.error("[auth] account email not sent", { kind: mail.kind, outcome, reason });
  }
}

function readConfig(): { databaseUrl: string; secret: string } | null {
  const { DATABASE_URL: databaseUrl, AUTH_SECRET: secret } = getServerEnv();
  return databaseUrl && secret && secret.length >= MIN_SECRET_LENGTH
    ? { databaseUrl, secret }
    : null;
}

export function isAuthConfigured(): boolean {
  return readConfig() !== null;
}

/** Inscription et mot de passe oublié : inutiles si aucun lien ne peut parvenir au lecteur. */
export function canEmailAccounts(): boolean {
  return isAuthConfigured() && (isEmailConfigured() || !isProduction());
}

/** `null` tant que `DATABASE_URL` et `AUTH_SECRET` ne sont pas renseignées. */
export function getAccounts(): Accounts | null {
  const config = readConfig();

  if (!config) {
    return null;
  }

  const key = `${config.databaseUrl} ${config.secret}`;

  if (shared.cyberbriefAccounts?.key !== key) {
    void shared.cyberbriefAccounts?.accounts.close();
    shared.cyberbriefAccounts = {
      key,
      accounts: createAccounts({
        ...config,
        siteUrl: getSiteUrl(),
        deliver,
        defer: (task) => after(task),
      }),
    };
  }

  return shared.cyberbriefAccounts.accounts;
}

/** Seuls en-têtes utiles aux comptes : session, adresse IP et navigateur. */
export function visitorHeaders(source: Pick<Headers, "get">): Headers {
  const kept = new Headers();

  for (const name of ["cookie", "x-forwarded-for", "user-agent"]) {
    const value = source.get(name);

    if (value) {
      kept.set(name, value);
    }
  }

  return kept;
}

export const getVisitorHeaders = async () => visitorHeaders(await headers());

/** À appeler depuis une Server Action ou une route, seules à pouvoir poser des cookies. */
export async function setSessionCookies(list: SessionCookie[]): Promise<void> {
  const store = await cookies();

  for (const cookie of list) {
    store.set(cookie);
  }
}
