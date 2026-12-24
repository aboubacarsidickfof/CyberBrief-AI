import { betterAuth } from "better-auth";
import { parseSetCookieHeader, splitSetCookieHeader } from "better-auth/cookies";
import { Kysely, PostgresDialect } from "kysely";
import pg from "pg";

import { defaultLocale, isLocale, type Locale } from "@/lib/i18n/config";

/**
 * Comptes, sessions et mots de passe. Better Auth fait le travail sensible ;
 * aucune de ses adresses n'est publiée : seuls nos formulaires l'appellent.
 */

const HOUR = 60 * 60;
const DAY = 24 * HOUR;

export const SESSION_COOKIE_PREFIX = "cyberbrief";

export type AccountMail = {
  /** `existing` : quelqu'un s'inscrit avec l'adresse d'un compte existant. */
  kind: "confirm" | "reset" | "existing";
  to: string;
  locale: Locale;
  url: string;
};

export type SessionCookie = {
  name: string;
  value: string;
  maxAge?: number;
  path?: string;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "lax" | "strict" | "none";
};

export type AccountSession = { userId: string; email: string; sessionId: string };

type Options = {
  databaseUrl: string;
  secret: string;
  siteUrl: string;
  deliver: (mail: AccountMail) => Promise<void>;
  /** Termine un envoi après la réponse : sa durée ne révèle pas si un compte existe. */
  defer?: (task: Promise<unknown>) => void;
};

function errorCode(error: unknown): string | undefined {
  const { body, code } = error as { body?: { code?: string }; code?: string };
  return body?.code ?? code;
}

function readCookies(headers: Headers): SessionCookie[] {
  return headers
    .getSetCookie()
    .flatMap(splitSetCookieHeader)
    .flatMap((header) =>
      [...parseSetCookieHeader(header)].map(([name, attributes]) => ({
        name,
        value: attributes.value,
        maxAge: attributes["max-age"],
        path: attributes.path,
        httpOnly: attributes.httponly,
        secure: attributes.secure,
        sameSite: attributes.samesite,
      })),
    );
}

export function createAccounts({ databaseUrl, secret, siteUrl, deliver, defer }: Options) {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: 5,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 15_000,
    // Seul ce rôle lit les mots de passe et les sessions.
    options: "-c role=cyberbrief_auth",
  });
  pool.on("error", () => console.error("[auth] idle connection lost"));

  const link = (path: string, token?: string) => {
    const url = new URL(path, siteUrl);

    if (token) {
      url.searchParams.set("token", token);
    }

    return url.toString();
  };
  /** L'adresse de retour est la nôtre : `/{langue}/…`. */
  const returnPath = (url: string) => new URL(url).searchParams.get("callbackURL") ?? "/";
  const localeOf = (path: string) => {
    const segment = path.split("/")[1] ?? "";
    return isLocale(segment) ? segment : defaultLocale;
  };

  const auth = betterAuth({
    baseURL: siteUrl,
    secret,
    telemetry: { enabled: false },
    // Les messages d'origine contiennent des adresses e-mail.
    logger: {
      level: "error",
      log: () => console.error("[auth] account operation failed"),
    },
    database: {
      db: new Kysely({ dialect: new PostgresDialect({ pool }) }),
      type: "postgres",
      schemaName: "auth",
      transaction: true,
    },
    advanced: {
      cookiePrefix: SESSION_COOKIE_PREFIX,
      database: { generateId: "uuid" },
      ...(defer ? { backgroundTasks: { handler: defer } } : {}),
    },
    user: {
      modelName: "users",
      fields: {
        emailVerified: "email_verified",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
      additionalFields: {
        // Lu par la fonction SQL qui crée le profil.
        details: { type: "json", required: false, fieldName: "raw_user_meta_data" },
      },
    },
    session: {
      modelName: "sessions",
      expiresIn: 30 * DAY,
      updateAge: DAY,
      fields: {
        userId: "user_id",
        expiresAt: "not_after",
        createdAt: "created_at",
        updatedAt: "updated_at",
        ipAddress: "ip_address",
        userAgent: "user_agent",
      },
    },
    account: {
      modelName: "accounts",
      fields: {
        userId: "user_id",
        accountId: "account_id",
        providerId: "provider_id",
        accessToken: "access_token",
        refreshToken: "refresh_token",
        idToken: "id_token",
        accessTokenExpiresAt: "access_token_expires_at",
        refreshTokenExpiresAt: "refresh_token_expires_at",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
    },
    verification: {
      modelName: "verifications",
      storeIdentifier: "hashed",
      fields: { expiresAt: "expires_at", createdAt: "created_at", updatedAt: "updated_at" },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 12,
      // Longueur maximale acceptée par le formulaire de connexion.
      maxPasswordLength: 256,
      resetPasswordTokenExpiresIn: HOUR,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url, token }) => {
        const path = returnPath(url);
        await deliver({
          kind: "reset",
          to: user.email,
          locale: localeOf(path),
          url: link(path, token),
        });
      },
      onExistingUserSignUp: async ({ user }) => {
        const { details } = user as { details?: { locale?: unknown } | null };
        const locale = isLocale(String(details?.locale)) ? (details!.locale as Locale) : "fr";
        await deliver({ kind: "existing", to: user.email, locale, url: link(`/${locale}`) });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: DAY,
      sendVerificationEmail: async ({ user, url, token }) => {
        const path = returnPath(url);
        await deliver({
          kind: "confirm",
          to: user.email,
          locale: localeOf(path),
          url: link(path, token),
        });
      },
    },
  });

  async function passwordHash(userId: string): Promise<string | null> {
    const { rows } = await pool.query<{ password: string | null }>(
      "select password from auth.accounts where user_id = $1 and provider_id = 'credential'",
      [userId],
    );
    return rows[0]?.password ?? null;
  }

  async function checkPassword(userId: string, password: string): Promise<boolean> {
    const hash = await passwordHash(userId);
    return hash !== null && (await auth.$context).password.verify({ hash, password });
  }

  /** Compte désigné par un lien de mot de passe oublié encore valable. */
  async function resetOwner(token: string): Promise<{ id: string; email: string } | null> {
    const { internalAdapter } = await auth.$context;
    const found = await internalAdapter.findVerificationValue(`reset-password:${token}`);

    return found && found.expiresAt > new Date()
      ? await internalAdapter.findUserById(found.value)
      : null;
  }

  return {
    /** Même issue, que l'adresse soit déjà inscrite ou non. */
    async signUp(input: {
      email: string;
      password: string;
      displayName?: string;
      locale: Locale;
      returnPath: string;
    }): Promise<void> {
      await auth.api.signUpEmail({
        body: {
          email: input.email,
          password: input.password,
          name: input.displayName ?? "",
          callbackURL: input.returnPath,
          details: {
            locale: input.locale,
            ...(input.displayName ? { display_name: input.displayName } : {}),
          },
        },
      });
    },

    /** `visitor` : adresse IP et navigateur, enregistrés avec la session. */
    async signIn(
      input: { email: string; password: string; returnPath: string },
      visitor: Headers,
    ): Promise<
      | { status: "ok"; userId: string; cookies: SessionCookie[] }
      | { status: "invalid" | "unconfirmed" }
    > {
      try {
        const { headers, response } = await auth.api.signInEmail({
          body: { email: input.email, password: input.password, callbackURL: input.returnPath },
          headers: visitor,
          returnHeaders: true,
        });
        return { status: "ok", userId: response.user.id, cookies: readCookies(headers) };
      } catch (error) {
        const code = errorCode(error);

        if (code === "EMAIL_NOT_VERIFIED") {
          return { status: "unconfirmed" };
        }

        if (
          code === "INVALID_EMAIL_OR_PASSWORD" ||
          (error instanceof Error && error.message.includes("account_suspended"))
        ) {
          return { status: "invalid" };
        }

        throw error;
      }
    },

    async confirmEmail(
      token: string,
      visitor: Headers,
    ): Promise<{ status: "ok" | "already" | "invalid"; cookies: SessionCookie[] }> {
      try {
        const { headers } = await auth.api.verifyEmail({
          query: { token },
          headers: visitor,
          returnHeaders: true,
        });
        const cookies = readCookies(headers);
        return { status: cookies.length > 0 ? "ok" : "already", cookies };
      } catch (error) {
        if (["INVALID_TOKEN", "TOKEN_EXPIRED", "USER_NOT_FOUND"].includes(errorCode(error) ?? "")) {
          return { status: "invalid", cookies: [] };
        }

        throw error;
      }
    },

    async requestReset(input: { email: string; returnPath: string }): Promise<void> {
      await auth.api.requestPasswordReset({
        body: { email: input.email, redirectTo: input.returnPath },
      });
    },

    async resetEmail(token: string): Promise<string | null> {
      return (await resetOwner(token))?.email ?? null;
    },

    async resetPassword(
      token: string,
      password: string,
    ): Promise<"ok" | "invalid_token" | "same_password"> {
      const owner = await resetOwner(token);

      if (!owner) {
        return "invalid_token";
      }

      if (await checkPassword(owner.id, password)) {
        return "same_password";
      }

      try {
        await auth.api.resetPassword({ body: { token, newPassword: password } });
        return "ok";
      } catch (error) {
        if (errorCode(error) === "INVALID_TOKEN") {
          return "invalid_token";
        }

        throw error;
      }
    },

    /** `refresh` : seulement là où les cookies renvoyés peuvent être posés. */
    async readSession(
      headers: Headers,
      { refresh = false } = {},
    ): Promise<{ session: AccountSession | null; cookies: SessionCookie[] }> {
      const result = await auth.api.getSession({
        headers,
        query: { disableRefresh: !refresh },
        returnHeaders: true,
      });
      const data = result.response;

      return {
        session: data
          ? { userId: data.user.id, email: data.user.email, sessionId: data.session.id }
          : null,
        cookies: readCookies(result.headers),
      };
    },

    async signOut(headers: Headers): Promise<SessionCookie[]> {
      const result = await auth.api.signOut({ headers, returnHeaders: true });
      return readCookies(result.headers);
    },

    checkPassword,

    async deleteUser(userId: string): Promise<void> {
      await pool.query("delete from auth.users where id = $1", [userId]);
    },

    close: () => pool.end(),
  };
}

export type Accounts = ReturnType<typeof createAccounts>;
