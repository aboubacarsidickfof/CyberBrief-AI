import { accountPath } from "@/lib/auth/paths";
import { fillTemplate } from "@/lib/content/format";
import { articlePath, unsubscribePath } from "@/lib/content/paths";
import { defaultLocale, isLocale, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";

import type { AlertEmailClaim } from "./alert-emails";

const MAX_ARTICLES = 20;
const MAX_SUBJECT_LENGTH = 200;

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  headers: Record<string, string>;
};

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ENTITIES[character] ?? character);
}

function singleLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Un seul e-mail pour tous les articles repérés, dans la langue du lecteur. */
export function buildAlertEmail(
  claim: AlertEmailClaim,
  dictionaries: Record<Locale, Dictionary>,
  appUrl: string,
): EmailMessage {
  const locale = isLocale(claim.locale) ? claim.locale : defaultLocale;
  const { emails: copy, news } = dictionaries[locale];
  const token = encodeURIComponent(claim.unsubscribeToken);
  const unsubscribeUrl = `${appUrl}${unsubscribePath(locale)}?token=${token}`;
  const notificationsUrl = `${appUrl}${accountPath(locale, "notifications")}`;
  const settingsUrl = `${appUrl}${accountPath(locale, "alerts")}`;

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
  const more = remaining > 0 ? fillTemplate(copy.more, { count: remaining }) : null;
  const intro = claim.total === 1 ? copy.introOne : copy.introMany;
  const subject =
    claim.total === 1 && articles[0]
      ? articles[0].title
      : fillTemplate(copy.subjectMany, { count: claim.total });

  const text = [
    intro,
    ...articles.map(({ title, details, url }) => [title, details, url].filter(Boolean).join("\n")),
    ...(more ? [`${more}\n${notificationsUrl}`] : []),
    "--",
    `${copy.reason}\n${copy.settings} : ${settingsUrl}\n${copy.unsubscribe} : ${unsubscribeUrl}`,
  ].join("\n\n");

  const link = (url: string, label: string, style = "color:#0369a1") =>
    `<a href="${escapeHtml(url)}" style="${style}">${escapeHtml(label)}</a>`;
  const html = `<!doctype html>
<html lang="${locale}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:16px;background:#f4f6f8;color:#111827;font-family:Arial,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:600px;margin:0 auto;padding:24px;background:#ffffff;border-radius:12px">
<p style="margin:0 0 16px;font-weight:bold">CyberBrief AI</p>
<p style="margin:0 0 8px">${escapeHtml(intro)}</p>
${articles
  .map(
    ({ title, details, url }) => `<div style="padding:16px 0;border-top:1px solid #e5e7eb">
${link(url, title, "color:#0369a1;font-weight:bold")}
<div style="margin-top:4px;color:#4b5563;font-size:14px">${escapeHtml(details)}</div>
</div>`,
  )
  .join("\n")}
${more ? `<p style="padding-top:16px;border-top:1px solid #e5e7eb">${link(notificationsUrl, more)}</p>` : ""}
<p style="margin:16px 0 0;padding-top:16px;border-top:1px solid #e5e7eb;color:#4b5563;font-size:13px">${escapeHtml(copy.reason)}<br>
${link(settingsUrl, copy.settings)} · ${link(unsubscribeUrl, copy.unsubscribe)}</p>
</div>
</body>
</html>`;

  return {
    to: claim.email,
    subject: subject.slice(0, MAX_SUBJECT_LENGTH),
    html,
    text,
    headers: {
      // Bouton des messageries (RFC 8058) : POST sans connexion sur cette adresse.
      "List-Unsubscribe": `<${appUrl}/api/v1/email/unsubscribe?token=${token}&lang=${locale}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}
