import "server-only";

import Link from "next/link";
import { redirect } from "next/navigation";

import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { LoginForm, type AuthNotice } from "@/components/auth/login-form";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { SignUpForm } from "@/components/auth/signup-form";
import { LegalNote } from "@/components/legal/legal-view";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/dal";
import { authPath, sanitizeNextPath } from "@/lib/auth/paths";
import type { Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import type { AuthMessages } from "@/lib/i18n/types";
import { getAccounts } from "@/server/auth";

type SearchParams = Record<string, string | string[] | undefined>;

type ContentProps = {
  locale: Locale;
  searchParams: Promise<SearchParams>;
  messages: AuthMessages;
  unavailable: boolean;
};

function readParam(params: SearchParams, key: string): string | undefined {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

/** Paramètres d'état acceptés sur la page de connexion. */
const loginNotices: Record<string, AuthNotice> = {
  "mot-de-passe-modifie": { code: "password_updated", tone: "success" },
  "email-confirme": { code: "email_confirmed", tone: "success" },
  "lien-invalide": { code: "invalid_or_expired_link", tone: "error" },
  "compte-supprime": { code: "account_deleted", tone: "success" },
  deconnexion: { code: "signed_out", tone: "info" },
};

export async function LoginContent({ locale, searchParams, messages, unavailable }: ContentProps) {
  const query = await searchParams;
  const next = sanitizeNextPath(readParam(query, "suivant"), locale) ?? undefined;
  const user = await getCurrentUser();

  if (user) {
    redirect(next ?? authPath(locale, "dashboard"));
  }

  const noticeKey = readParam(query, "etat");
  const initialNotice = noticeKey ? (loginNotices[noticeKey] ?? null) : null;

  return (
    <LoginForm
      locale={locale}
      next={next}
      messages={messages}
      unavailable={unavailable}
      initialNotice={initialNotice}
    />
  );
}

export async function SignUpContent({ locale, searchParams, messages, unavailable }: ContentProps) {
  const query = await searchParams;
  const next = sanitizeNextPath(readParam(query, "suivant"), locale) ?? undefined;
  const user = await getCurrentUser();

  if (user) {
    redirect(next ?? authPath(locale, "dashboard"));
  }

  return (
    <SignUpForm
      locale={locale}
      next={next}
      messages={messages}
      unavailable={unavailable}
      legalNote={
        <LegalNote
          locale={locale}
          template={getDictionary(locale).legal.signupNote}
          className="text-muted text-xs leading-relaxed"
        />
      }
    />
  );
}

/** Ouverte aussi à un lecteur connecté : ses réglages y mènent pour changer de mot de passe. */
export function ForgotPasswordContent({
  locale,
  messages,
  unavailable,
}: Omit<ContentProps, "searchParams">) {
  return <ForgotPasswordForm locale={locale} messages={messages} unavailable={unavailable} />;
}

/** Compte du lien reçu par e-mail, ou `null` si ce lien n'est plus valable. */
async function readResetEmail(token: string | undefined): Promise<string | null> {
  try {
    return token ? ((await getAccounts()?.resetEmail(token)) ?? null) : null;
  } catch {
    console.error("[auth] reset link check failed");
    return null;
  }
}

export async function ResetPasswordContent({
  locale,
  searchParams,
  messages,
  unavailable,
}: ContentProps) {
  const token = readParam(await searchParams, "token");
  const email = await readResetEmail(token);

  if (!token || !email) {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-foreground text-lg font-semibold">
            {messages.resetPassword.invalidTitle}
          </h2>
          <p className="text-muted mt-1.5 text-sm leading-relaxed">
            {messages.resetPassword.invalidText}
          </p>
        </div>
        <div className="flex flex-col gap-2.5">
          <Link
            href={authPath(locale, "forgotPassword")}
            className={buttonVariants({ size: "lg", className: "w-full" })}
          >
            {messages.resetPassword.requestNewLink}
          </Link>
          <Link
            href={authPath(locale, "login")}
            className={buttonVariants({
              variant: "secondary",
              size: "lg",
              className: "w-full",
            })}
          >
            {messages.resetPassword.backToLogin}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <ResetPasswordForm
      locale={locale}
      email={email}
      token={token}
      messages={messages}
      unavailable={unavailable}
    />
  );
}
