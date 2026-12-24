import { accountPath } from "@/lib/auth/paths";
import { fillTemplate } from "@/lib/content/format";
import { articlePath } from "@/lib/content/paths";
import { defaultLocale, isLocale, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import type { PushDevice } from "@/lib/validation/push";

/** Les services acceptent environ 4 Ko, chiffrement compris. */
const MAX_TITLE_LENGTH = 200;
const MAX_BODY_LENGTH = 240;

/** `emailId` : identifiant commun aux envois, ici celui du message. */
export type PushClaim = {
  emailId: string;
  subscription: PushDevice;
  locale: string;
  total: number;
  articles: { slug: string; title: string; alert: string | null }[];
};

export type PushPayload = { title: string; body: string; url: string; tag: string; lang: Locale };

function shorten(value: string, length: number): string {
  const text = value.replace(/\s+/g, " ").trim();
  return text.length <= length ? text : `${text.slice(0, length - 1)}…`;
}

export function buildPushPayload(
  claim: PushClaim,
  dictionaries: Record<Locale, Pick<Dictionary, "push">>,
): PushPayload {
  const locale = isLocale(claim.locale) ? claim.locale : defaultLocale;
  const [article] = claim.articles;
  const common = { tag: claim.emailId, lang: locale };

  if (claim.total === 1 && article) {
    return {
      ...common,
      title: shorten(article.title, MAX_TITLE_LENGTH),
      body: shorten(article.alert ?? "", MAX_BODY_LENGTH),
      url: articlePath(locale, article.slug),
    };
  }

  return {
    ...common,
    title: fillTemplate(dictionaries[locale].push.many, { count: claim.total }),
    body: shorten(claim.articles.map(({ title }) => title).join(" · "), MAX_BODY_LENGTH),
    url: accountPath(locale, "notifications"),
  };
}
