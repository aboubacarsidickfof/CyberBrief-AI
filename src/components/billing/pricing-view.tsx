import { Check } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import { BillingForm } from "@/components/billing/billing-form";
import { ContentPageHeader } from "@/components/content/page-header";
import { LegalNote } from "@/components/legal/legal-view";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/dal";
import { accountPath, authPath } from "@/lib/auth/paths";
import { fillTemplate, formatPrice } from "@/lib/content/format";
import { pricingPath } from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { publicPageMetadata } from "@/lib/seo";
import { ALERT_LIMITS } from "@/lib/validation/alerts";
import { getProOffer } from "@/server/queries/billing";

export function pricingPageMetadata(locale: Locale): Metadata {
  const { pricing } = getDictionary(locale);

  return publicPageMetadata({
    locale,
    title: pricing.metadataTitle,
    description: pricing.description,
    path: pricingPath(locale),
    languages: { fr: pricingPath("fr"), en: pricingPath("en") },
  });
}

type ViewProps = { locale: Locale; dict: Dictionary };

export function PricingPageView({ locale }: { locale: Locale }) {
  const dict = getDictionary(locale);
  const { pricing } = dict;
  const loading = <p className="text-muted text-sm">{dict.auth.common.loading}</p>;

  return (
    <main id="main" className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-5xl px-5 py-14 sm:px-8 sm:py-20">
        <ContentPageHeader
          eyebrow={pricing.eyebrow}
          title={pricing.title}
          description={pricing.description}
        />
        <div className="mt-10 grid gap-5 md:grid-cols-2">
          <Plan
            name={dict.auth.roles.free}
            features={pricing.freeFeatures.map((item) =>
              fillTemplate(item, { limit: ALERT_LIMITS.free }),
            )}
          >
            <Suspense fallback={loading}>
              <FreeActions locale={locale} dict={dict} />
            </Suspense>
          </Plan>
          <Plan
            name={dict.auth.roles.pro}
            highlighted
            features={pricing.proFeatures.map((item) =>
              fillTemplate(item, { limit: ALERT_LIMITS.pro }),
            )}
          >
            <Suspense fallback={loading}>
              <ProActions locale={locale} dict={dict} />
            </Suspense>
          </Plan>
        </div>
        <p className="text-muted mt-6 text-sm leading-relaxed">{pricing.terms}</p>
        <LegalNote
          locale={locale}
          template={dict.legal.pricingNote}
          className="text-muted mt-2 text-sm leading-relaxed"
        />
      </div>
    </main>
  );
}

type PlanProps = {
  name: string;
  features: string[];
  highlighted?: boolean;
  children: ReactNode;
};

function Plan({ name, features, highlighted, children }: PlanProps) {
  return (
    <section
      className={`bg-surface/70 flex flex-col rounded-3xl border p-6 backdrop-blur sm:p-8 ${
        highlighted ? "border-accent/50" : "border-line/80"
      }`}
    >
      <h2 className="text-xl font-semibold tracking-tight">{name}</h2>
      <ul className="mt-5 mb-8 space-y-3 text-sm">
        {features.map((feature) => (
          <li key={feature} className="flex gap-3">
            <Check className="text-accent-strong mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {feature}
          </li>
        ))}
      </ul>
      <div className="mt-auto">{children}</div>
    </section>
  );
}

async function FreeActions({ locale, dict }: ViewProps) {
  const user = await getCurrentUser();

  return user ? (
    <p className="text-muted text-sm">
      {user.role === "free" ? dict.pricing.currentPlan : dict.pricing.included}
    </p>
  ) : (
    <Link href={authPath(locale, "signup")} className={buttonVariants({ variant: "secondary" })}>
      {dict.navigation.signup}
    </Link>
  );
}

async function ProActions({ locale, dict }: ViewProps) {
  const { pricing } = dict;
  const [user, offer] = await Promise.all([getCurrentUser(), getProOffer()]);

  if (user && user.role !== "free") {
    return (
      <div className="space-y-4">
        <p className="text-sm">{pricing.alreadyPro}</p>
        <Link
          href={accountPath(locale, "settings")}
          className={buttonVariants({ variant: "secondary" })}
        >
          {pricing.manageLink}
        </Link>
      </div>
    );
  }

  if (offer.status !== "ok") {
    return <p className="text-muted text-sm">{pricing[offer.status]}</p>;
  }

  return (
    <div className="space-y-5">
      {offer.prices.map(({ id, interval, amount, currency }, index) => (
        <div key={id} className="flex flex-wrap items-center justify-between gap-3">
          <p>
            <span className="text-2xl font-semibold tracking-tight">
              {formatPrice(amount, currency, locale)}
            </span>{" "}
            <span className="text-muted text-sm">{pricing.per[interval]}</span>
          </p>
          <BillingForm
            locale={locale}
            interval={interval}
            label={pricing.subscribe[interval]}
            variant={index === 0 ? "primary" : "secondary"}
            copy={pricing.form}
          />
        </div>
      ))}
    </div>
  );
}
