import { Suspense, type ReactNode } from "react";

import { AuthFormSkeleton, AuthShell } from "@/components/auth/auth-shell";
import type { Locale } from "@/lib/i18n/config";

type AuthPageProps = {
  locale: Locale;
  copy: {
    eyebrow: string;
    title: string;
    subtitle: string;
  };
  backHomeLabel: string;
  loadingLabel: string;
  children: ReactNode;
};

/**
 * Enveloppe statique d'une page d'authentification : le contenu dynamique
 * (session, paramètres d'URL) est streamé derrière une frontière Suspense.
 */
export function AuthPage({
  locale,
  copy,
  backHomeLabel,
  loadingLabel,
  children,
}: AuthPageProps) {
  return (
    <AuthShell
      locale={locale}
      eyebrow={copy.eyebrow}
      title={copy.title}
      subtitle={copy.subtitle}
      backHomeLabel={backHomeLabel}
    >
      <Suspense fallback={<AuthFormSkeleton label={loadingLabel} />}>{children}</Suspense>
    </AuthShell>
  );
}
