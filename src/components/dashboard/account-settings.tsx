import "server-only";

import Link from "next/link";

import { linkClassName } from "@/components/auth/form-styles";
import {
  CategoriesForm,
  DeleteAccountForm,
  ProfileForm,
} from "@/components/dashboard/settings-forms";
import { SettingsSection } from "@/components/dashboard/settings-section";
import { SubscriptionPanel } from "@/components/billing/subscription-panel";
import { InstallCard } from "@/components/pwa/install-card";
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
      <SettingsSection id="subscription" title={copy.subscription.title}>
        <SubscriptionPanel
          locale={locale}
          dict={dict}
          user={user}
          returning={abonnement === "merci"}
        />
      </SettingsSection>

      <SettingsSection id="profile" title={copy.profileTitle}>
        <ProfileForm displayName={user.displayName} locale={user.locale ?? locale} copy={copy} />
      </SettingsSection>

      <SettingsSection id="categories" title={copy.categoriesTitle} text={copy.categoriesText}>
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
      </SettingsSection>

      <InstallCard copy={copy.install} />

      <SettingsSection id="password" title={copy.passwordTitle} text={copy.passwordText}>
        <Link href={authPath(locale, "forgotPassword")} className={`text-sm ${linkClassName}`}>
          {copy.passwordLink}
        </Link>
      </SettingsSection>

      <SettingsSection id="delete" title={copy.deleteTitle} text={copy.deleteText}>
        {user.role === "admin" ? (
          <p className="text-sm">{copy.errors.admin}</p>
        ) : (
          <DeleteAccountForm locale={locale} copy={copy} passwordCopy={auth.common} />
        )}
      </SettingsSection>
    </div>
  );
}
