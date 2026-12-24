import type { Locale } from "@/lib/i18n/config";

/** Mise en page commune des e-mails, en HTML et en texte. */

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  headers: Record<string, string>;
};

type EmailLink = { label: string; url: string };

export type EmailContent = {
  locale: Locale;
  subject: string;
  intro: string;
  button?: EmailLink;
  articles?: { title: string; url: string; details: string; summary?: string | null }[];
  more?: EmailLink | null;
  /** Pourquoi le destinataire reçoit cet e-mail. */
  reason: string;
  links: EmailLink[];
};

const MAX_SUBJECT_LENGTH = 200;
const SEPARATOR = "padding-top:16px;border-top:1px solid #e5e7eb";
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

export function singleLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function link({ url, label }: EmailLink, style = "color:#0369a1"): string {
  return `<a href="${escapeHtml(url)}" style="${style}">${escapeHtml(label)}</a>`;
}

export function renderEmail(
  content: EmailContent,
): Pick<EmailMessage, "subject" | "html" | "text"> {
  const { locale, intro, button, articles = [], more, reason, links } = content;
  const subject = singleLine(content.subject).slice(0, MAX_SUBJECT_LENGTH);

  const text = [
    intro,
    ...(button ? [`${button.label} : ${button.url}`] : []),
    ...articles.map(({ title, details, summary, url }) =>
      [title, details, summary, url].filter(Boolean).join("\n"),
    ),
    ...(more ? [`${more.label}\n${more.url}`] : []),
    "--",
    [reason, ...links.map(({ label, url }) => `${label} : ${url}`)].join("\n"),
  ].join("\n\n");

  const muted = (value: string) =>
    `<div style="margin-top:4px;color:#4b5563;font-size:14px">${escapeHtml(value)}</div>`;
  const body = [
    `<p style="margin:0 0 16px;font-weight:bold">CyberBrief AI</p>`,
    `<p style="margin:0 0 16px">${escapeHtml(intro)}</p>`,
    ...(button
      ? [
          `<p style="margin:0 0 16px">${link(button, "display:inline-block;padding:12px 20px;background:#1d4ed8;border-radius:8px;color:#ffffff;text-decoration:none")}</p>`,
        ]
      : []),
    ...articles.map(
      ({ title, url, details, summary }) => `<div style="padding-bottom:16px;${SEPARATOR}">
${link({ url, label: title }, "color:#0369a1;font-weight:bold")}
${details ? muted(details) : ""}
${summary ? `<div style="margin-top:8px;font-size:15px">${escapeHtml(summary)}</div>` : ""}
</div>`,
    ),
    ...(more ? [`<p style="${SEPARATOR}">${link(more)}</p>`] : []),
    `<p style="margin:16px 0 0;${SEPARATOR};color:#4b5563;font-size:13px">${escapeHtml(reason)}${
      links.length > 0 ? `<br>\n${links.map((entry) => link(entry)).join(" · ")}` : ""
    }</p>`,
  ].join("\n");

  return {
    subject,
    text,
    html: `<!doctype html>
<html lang="${locale}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:16px;background:#f4f6f8;color:#111827;font-family:Arial,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:600px;margin:0 auto;padding:24px;background:#ffffff;border-radius:12px">
${body}
</div>
</body>
</html>`,
  };
}

/** Bouton des messageries (RFC 8058) : POST sans connexion sur cette adresse. */
export function unsubscribeHeaders(appUrl: string, query: string): Record<string, string> {
  return {
    "List-Unsubscribe": `<${appUrl}/api/v1/email/unsubscribe?${query}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}
