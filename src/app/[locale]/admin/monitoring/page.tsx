import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AdminMonitoring } from "@/components/admin/monitoring";
import { AdminShell } from "@/components/admin/shell";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

type AdminPageProps = PageProps<"/[locale]/admin/monitoring">;

export async function generateMetadata({ params }: AdminPageProps): Promise<Metadata> {
  const { locale } = await params;
  const { admin } = getDictionary(locale);

  return privatePageMetadata(admin.monitoring.title, admin.monitoring.description);
}

export default async function Page({ params, searchParams }: AdminPageProps) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);

  return (
    <AdminShell
      locale={locale}
      dict={dict}
      current="monitoring"
      title={dict.admin.monitoring.title}
      description={dict.admin.monitoring.description}
    >
      <AdminMonitoring locale={locale} dict={dict} searchParams={searchParams} />
    </AdminShell>
  );
}
