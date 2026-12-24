import { fillTemplate } from "@/lib/content/format";
import { articlePath, newsletterConfirmPath, unsubscribePath } from "@/lib/content/paths";
import { defaultLocale, isLocale, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import type { CriticalityLevel } from "@/types/database";

import { renderEmail, singleLine, unsubscribeHeaders, type EmailMessage } from "./layout";

const MAX_SUMMARY_LENGTH = 280;

export type NewsletterClaim = {
  emailId: string;
  email: string;
  locale: string;
  unsubscribeToken: string;
  articles: {
    slug: string;
    title: string;
    summary: string | null;
    criticality: CriticalityLevel | null;
  }[];
};

/** Coupe entre deux mots. */
function shorten(value: string): string {
  const text = singleLine(value);

  return text.length <= MAX_SUMMARY_LENGTH
    ? text
    : `${text.slice(0, MAX_SUMMARY_LENGTH).replace(/\s+\S*$/, "")}…`;
}

export function buildNewsletterEmail(
  claim: NewsletterClaim,
  dictionaries: Record<Locale, Dictionary>,
  appUrl: string,
): EmailMessage {
  const locale = isLocale(claim.locale) ? claim.locale : defaultLocale;
  const { emails, news } = dictionaries[locale];
  const copy = emails.newsletter;
  const token = encodeURIComponent(claim.unsubscribeToken);
  const articles = claim.articles.map((article) => ({
    title: singleLine(article.title),
    url: `${appUrl}${articlePath(locale, article.slug)}`,
    details: article.criticality
      ? fillTemplate(emails.criticality, { level: news.criticality[article.criticality] })
      : "",
    summary: article.summary ? shorten(article.summary) : null,
  }));

  return {
    to: claim.email,
    ...renderEmail({
      locale,
      subject: fillTemplate(copy.subject, { title: articles[0]?.title ?? "" }),
      intro: copy.intro,
      articles,
      reason: copy.reason,
      links: [
        {
          label: copy.unsubscribe,
          url: `${appUrl}${unsubscribePath(locale)}?token=${token}&list=newsletter`,
        },
      ],
    }),
    headers: unsubscribeHeaders(appUrl, `token=${token}&lang=${locale}&list=newsletter`),
  };
}

export function buildConfirmationEmail(
  email: string,
  locale: Locale,
  token: string,
  dictionaries: Record<Locale, Dictionary>,
  appUrl: string,
): EmailMessage {
  const copy = dictionaries[locale].emails.confirmation;

  return {
    to: email,
    ...renderEmail({
      locale,
      subject: copy.subject,
      intro: copy.intro,
      button: {
        label: copy.button,
        url: `${appUrl}${newsletterConfirmPath(locale)}?token=${encodeURIComponent(token)}`,
      },
      reason: copy.reason,
      links: [],
    }),
    headers: {},
  };
}
