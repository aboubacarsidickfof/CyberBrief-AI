import "server-only";

import { StatePanel } from "@/components/content/state-panel";
import { AlertChangeForm, AlertForm, EmailFrequencyForm } from "@/components/dashboard/alert-forms";
import { PushCard } from "@/components/pwa/push-card";
import { Badge } from "@/components/ui/badge";
import { requireUser } from "@/lib/auth/dal";
import { accountPath } from "@/lib/auth/paths";
import { fillTemplate } from "@/lib/content/format";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { ALERT_LIMITS } from "@/lib/validation/alerts";
import { isEmailConfigured } from "@/server/email/resend";
import { getPushPublicKey } from "@/server/push/sender";
import { getAlerts, getEmailFrequency, type AlertSummary } from "@/server/queries/alerts";
import { getCategoryList, type CategorySummary } from "@/server/queries/categories";

const cardClassName = "border-line/80 bg-surface/70 rounded-3xl border p-6 backdrop-blur sm:p-7";
const summaryClassName =
  "text-accent-strong hover:text-foreground w-fit cursor-pointer text-sm font-medium transition-colors";

export async function Alerts({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  const user = await requireUser(locale, accountPath(locale, "alerts"));
  const [alerts, emailFrequency, categories] = await Promise.all([
    getAlerts(user.id),
    getEmailFrequency(user.id),
    getCategoryList(locale),
  ]);
  const { dashboard, news } = dict;
  const copy = dashboard.alerts;

  if (!alerts || !emailFrequency || categories.status === "unavailable") {
    return (
      <StatePanel
        tone="error"
        title={dashboard.unavailableTitle}
        text={dashboard.unavailableText}
      />
    );
  }

  const limit = ALERT_LIMITS[user.role];
  const checkboxes = (selected: string[]) =>
    categories.categories.map(({ id, name }) => ({ id, name, checked: selected.includes(id) }));

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <p className="text-muted max-w-2xl text-sm leading-relaxed">{copy.description}</p>
        <p className="text-sm">{fillTemplate(copy.usage, { count: alerts.length, limit })}</p>
      </div>

      <section aria-labelledby="alert-push-title" className={cardClassName}>
        <h2 id="alert-push-title" className="font-semibold">
          {dict.push.title}
        </h2>
        <PushCard
          publicKey={getPushPublicKey()}
          alertsHref={accountPath(locale, "alerts")}
          copy={dict.push}
        />
      </section>

      <section aria-labelledby="alert-emails-title" className={cardClassName}>
        <h2 id="alert-emails-title" className="font-semibold">
          {copy.emailTitle}
        </h2>
        {isEmailConfigured() ? (
          <>
            <p className="text-muted mt-2 mb-5 max-w-2xl text-sm leading-relaxed break-words">
              {fillTemplate(copy.emailText, { email: user.email ?? "" })}
            </p>
            <EmailFrequencyForm frequency={emailFrequency} copy={copy} />
          </>
        ) : (
          <p className="text-muted mt-2 text-sm">{copy.emailUnavailable}</p>
        )}
      </section>

      {alerts.map((alert) => (
        <section key={alert.id} aria-labelledby={`alert-${alert.id}`} className={cardClassName}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 basis-56 space-y-2">
              <h2 id={`alert-${alert.id}`} className="font-semibold break-words">
                {alert.name}
              </h2>
              {alert.is_active ? null : <Badge tone="neutral">{copy.paused}</Badge>}
              <Criteria
                alert={alert}
                categories={categories.categories}
                copy={copy}
                criticalityLabels={news.criticality}
              />
            </div>
            <AlertChangeForm
              alertId={alert.id}
              name={alert.name}
              isActive={alert.is_active}
              copy={copy}
            />
          </div>
          <details className="mt-4">
            <summary className={summaryClassName}>{copy.edit}</summary>
            <div className="mt-5">
              <AlertForm
                alertId={alert.id}
                version={alert.updated_at}
                name={alert.name}
                keywords={alert.keywords}
                minCriticality={alert.min_criticality}
                categories={checkboxes(alert.category_ids)}
                criticalityLabels={news.criticality}
                copy={copy}
              />
            </div>
          </details>
        </section>
      ))}

      {alerts.length < limit ? (
        <section aria-labelledby="new-alert-title" className={cardClassName}>
          <h2 id="new-alert-title" className="mb-5 font-semibold">
            {copy.newTitle}
          </h2>
          <AlertForm
            version={alerts.map((alert) => alert.id).join()}
            name=""
            keywords={[]}
            minCriticality={null}
            categories={checkboxes([])}
            criticalityLabels={news.criticality}
            copy={copy}
          />
        </section>
      ) : (
        <p className="text-muted text-sm">{copy.errors.limit_reached}</p>
      )}
    </div>
  );
}

type CriteriaProps = {
  alert: AlertSummary;
  categories: CategorySummary[];
  copy: Dictionary["dashboard"]["alerts"];
  criticalityLabels: Dictionary["news"]["criticality"];
};

function Criteria({ alert, categories, copy, criticalityLabels }: CriteriaProps) {
  const names = alert.category_ids.map(
    (id) => categories.find((category) => category.id === id)?.name ?? copy.unavailableCategory,
  );
  const rows = [
    [copy.categories, names.join(", ")],
    [copy.keywords, alert.keywords.join(", ")],
    [copy.minCriticality, alert.min_criticality ? criticalityLabels[alert.min_criticality] : ""],
  ].filter(([, value]) => value);

  return (
    <dl className="text-muted space-y-1 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex flex-wrap gap-x-2">
          <dt>{label}</dt>
          <dd className="text-foreground/90 min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
