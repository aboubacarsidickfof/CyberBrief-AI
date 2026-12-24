import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ContentPageHeader } from "@/components/content/page-header";
import { fillTemplate, formatContentDate } from "@/lib/content/format";
import { contentPath } from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { legalDocument, LEGAL_UPDATED_AT, type LegalPage } from "@/lib/legal/documents";
import { publicPageMetadata } from "@/lib/seo";
import { getLegal } from "@/server/legal";

export function legalPageMetadata(locale: Locale, page: LegalPage): Metadata {
  if (!getLegal()) {
    notFound();
  }

  const { legal } = getDictionary(locale);

  return publicPageMetadata({
    locale,
    title: legal.pages[page].title,
    description: legal.pages[page].description,
    path: contentPath(locale, page),
    languages: { fr: contentPath("fr", page), en: contentPath("en", page) },
  });
}

export function LegalPageView({ locale, page }: { locale: Locale; page: LegalPage }) {
  const data = getLegal();

  if (!data) {
    notFound();
  }

  const { legal } = getDictionary(locale);
  const sections = legalDocument(page, locale, data.identity, data.services);

  return (
    <main id="main" className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-3xl px-5 py-14 sm:px-8 sm:py-20">
        <ContentPageHeader
          eyebrow={legal.eyebrow}
          title={legal.pages[page].title}
          description={legal.pages[page].description}
        />
        <p className="text-muted mt-4 text-sm">
          {fillTemplate(legal.updated, { date: formatContentDate(LEGAL_UPDATED_AT, locale) ?? "" })}
        </p>
        {data.draft ? (
          <p className="border-line bg-surface mt-6 rounded-2xl border p-4 text-sm font-medium">
            {legal.draft}
          </p>
        ) : null}
        <div className="mt-10 space-y-10">
          {sections.map(({ id, title, blocks }) => (
            <section key={id} aria-labelledby={id}>
              <h2 id={id} className="scroll-mt-24 text-xl font-semibold tracking-tight">
                {title}
              </h2>
              {blocks.map((block, index) =>
                Array.isArray(block) ? (
                  <ul
                    key={index}
                    className="marker:text-accent-strong mt-3 list-disc space-y-2 pl-5"
                  >
                    {block.map((item) => (
                      <li key={item} className="leading-relaxed break-words">
                        {item}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p key={index} className="mt-3 leading-relaxed break-words">
                    {block}
                  </p>
                ),
              )}
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}

/** Phrase avec un lien vers une page légale à la place de `{terms}` ou `{privacy}`. */
export function LegalNote({
  locale,
  template,
  className,
}: {
  locale: Locale;
  template: string;
  className?: string;
}) {
  if (!getLegal()) {
    return null;
  }

  const { legal } = getDictionary(locale);

  return (
    <p className={className}>
      {template.split(/(\{terms\}|\{privacy\})/).map((part, index) => {
        const page = part === "{terms}" ? "terms" : part === "{privacy}" ? "privacy" : null;

        return page ? (
          <Link
            key={index}
            href={contentPath(locale, page)}
            className="text-accent-strong underline underline-offset-4"
          >
            {legal.links[page]}
          </Link>
        ) : (
          part
        );
      })}
    </p>
  );
}
