import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AdminArticleList } from "@/components/admin/article-list";
import { AdminShell } from "@/components/admin/shell";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin">): Promise<Metadata> {
  const { locale } = await params;
  const { admin } = getDictionary(locale);

  return privatePageMetadata(admin.metadataTitle, admin.description);
}

export default async function AdminPage({ params, searchParams }: PageProps<"/[locale]/admin">) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);

  return (
    <AdminShell
      locale={locale}
      dict={dict}
      current="articles"
      title={dict.admin.title}
      description={dict.admin.description}
    >
      <AdminArticleList locale={locale} dict={dict} searchParams={searchParams} />
    </AdminShell>
  );
}
