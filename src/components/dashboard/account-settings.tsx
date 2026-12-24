import "server-only";

import Link from "next/link";
import type { ReactNode } from "react";

import { linkClassName } from "@/components/auth/form-styles";
import {
  CategoriesForm,
  DeleteAccountForm,
  ProfileForm,
} from "@/components/dashboard/settings-forms";
import { SubscriptionPanel } from "@/components/billing/subscription-panel";
import { requireUser } from "@/lib/auth/dal";
import { accountPath, authPath } from "@/lib/auth/paths";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import type { SearchParamsRecord } from "@/lib/validation/content";
import { getFollowedCategoryIds } from "@/server/queries/account";
import { getCategoryList } from "@/server/queries/categories";

type AccountSettingsProps = {
  locale: Locale;
  dict: Dictionary;
  searchParams: Promise<SearchParamsRecord>;
};

export async function AccountSettings({ locale, dict, searchParams }: AccountSettingsProps) {
  const { abonnement } = await searchParams;
  const user = await requireUser(locale, accountPath(locale, "settings"));
  const [categories, followed] = await Promise.all([
    getCategoryList(locale),
    getFollowedCategoryIds(user.id),
  ]);
  const { dashboard, auth } = dict;
  const copy = dashboard.settings;

  return (
    <div className="space-y-5">
      <Section id="subscription" title={copy.subscription.title}>
        <SubscriptionPanel
          locale={locale}
          dict={dict}
          user={user}
          returning={abonnement === "merci"}
        />
      </Section>

      <Section id="profile" title={copy.profileTitle}>
        <ProfileForm displayName={user.displayName} locale={user.locale ?? locale} copy={copy} />
      </Section>

      <Section id="categories" title={copy.categoriesTitle} text={copy.categoriesText}>
        {categories.status === "ok" && followed ? (
          <CategoriesForm
            categories={categories.categories.map(({ id, name }) => ({
              id,
              name,
              checked: followed.includes(id),
            }))}
            copy={copy}
          />
        ) : (
          <p role="alert" className="text-muted text-sm">
            {copy.categoriesUnavailable}
          </p>
        )}
      </Section>

      <Section id="password" title={copy.passwordTitle} text={copy.passwordText}>
        <Link href={authPath(locale, "forgotPassword")} className={`text-sm ${linkClassName}`}>
          {copy.passwordLink}
        </Link>
      </Section>

      <Section id="delete" title={copy.deleteTitle} text={copy.deleteText}>
        {user.role === "admin" ? (
          <p className="text-sm">{copy.errors.admin}</p>
        ) : (
          <DeleteAccountForm locale={locale} copy={copy} passwordCopy={auth.common} />
        )}
      </Section>
    </div>
  );
}

type SectionProps = { id: string; title: string; text?: string; children: ReactNode };

function Section({ id, title, text, children }: SectionProps) {
  const titleId = `settings-${id}-title`;

  return (
    <section
      aria-labelledby={titleId}
      className="border-line/80 bg-surface/70 rounded-3xl border p-6 backdrop-blur sm:p-7"
    >
      <h2 id={titleId} className="text-foreground text-base font-semibold">
        {title}
      </h2>
      {text ? <p className="text-muted mt-2 max-w-2xl text-sm leading-relaxed">{text}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}
