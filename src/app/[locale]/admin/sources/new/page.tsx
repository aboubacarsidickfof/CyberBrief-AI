import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SourceEditor } from "@/components/admin/source-editor";
import { AdminShell } from "@/components/admin/shell";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

type AdminPageProps = PageProps<"/[locale]/admin/sources/new">;

export async function generateMetadata({ params }: AdminPageProps): Promise<Metadata> {
  const { locale } = await params;
  const { admin } = getDictionary(locale);

  return privatePageMetadata(admin.sources.newTitle, admin.sources.newDescription);
}

export default async function Page({ params }: AdminPageProps) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);

  return (
    <AdminShell
      locale={locale}
      dict={dict}
      current="sources"
      title={dict.admin.sources.newTitle}
      description={dict.admin.sources.newDescription}
    >
      <SourceEditor locale={locale} dict={dict} />
    </AdminShell>
  );
}
