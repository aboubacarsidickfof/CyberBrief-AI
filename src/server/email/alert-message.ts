import { accountPath } from "@/lib/auth/paths";
import { fillTemplate } from "@/lib/content/format";
import { articlePath, unsubscribePath } from "@/lib/content/paths";
import { defaultLocale, isLocale, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import type { CriticalityLevel } from "@/types/database";

import { renderEmail, singleLine, unsubscribeHeaders, type EmailMessage } from "./layout";

const MAX_ARTICLES = 20;

export type AlertEmailClaim = {
  emailId: string;
  email: string;
  locale: string;
  unsubscribeToken: string;
  total: number;
  articles: {
    slug: string;
    title: string;
    criticality: CriticalityLevel | null;
    alert: string | null;
  }[];
};

/** Un seul e-mail pour tous les articles repérés, dans la langue du lecteur. */
export function buildAlertEmail(
  claim: AlertEmailClaim,
  dictionaries: Record<Locale, Dictionary>,
  appUrl: string,
): EmailMessage {
  const locale = isLocale(claim.locale) ? claim.locale : defaultLocale;
  const { emails: copy, news } = dictionaries[locale];
  const token = encodeURIComponent(claim.unsubscribeToken);
  const articles = claim.articles.slice(0, MAX_ARTICLES).map((article) => ({
    title: singleLine(article.title),
    url: `${appUrl}${articlePath(locale, article.slug)}`,
    details: [
      article.criticality
        ? fillTemplate(copy.criticality, { level: news.criticality[article.criticality] })
        : null,
      article.alert ? fillTemplate(copy.fromAlert, { name: singleLine(article.alert) }) : null,
    ]
      .filter(Boolean)
      .join(" · "),
  }));
  const remaining = claim.total - articles.length;

  return {
    to: claim.email,
    ...renderEmail({
      locale,
      subject:
        claim.total === 1 && articles[0]
          ? articles[0].title
          : fillTemplate(copy.subjectMany, { count: claim.total }),
      intro: claim.total === 1 ? copy.introOne : copy.introMany,
      articles,
      more:
        remaining > 0
          ? {
              label: fillTemplate(copy.more, { count: remaining }),
              url: `${appUrl}${accountPath(locale, "notifications")}`,
            }
          : null,
      reason: copy.reason,
      links: [
        { label: copy.settings, url: `${appUrl}${accountPath(locale, "alerts")}` },
        {
          label: copy.unsubscribe,
          url: `${appUrl}${unsubscribePath(locale)}?token=${token}`,
        },
      ],
    }),
    headers: unsubscribeHeaders(appUrl, `token=${token}&lang=${locale}`),
  };
}
