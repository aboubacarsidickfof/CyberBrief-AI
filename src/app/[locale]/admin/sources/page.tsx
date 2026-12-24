import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AdminSourceList } from "@/components/admin/source-list";
import { AdminShell } from "@/components/admin/shell";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

type AdminPageProps = PageProps<"/[locale]/admin/sources">;

export async function generateMetadata({ params }: AdminPageProps): Promise<Metadata> {
  const { locale } = await params;
  const { admin } = getDictionary(locale);

  return privatePageMetadata(admin.sources.title, admin.sources.description);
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
      title={dict.admin.sources.title}
      description={dict.admin.sources.description}
    >
      <AdminSourceList locale={locale} dict={dict} />
    </AdminShell>
  );
}
