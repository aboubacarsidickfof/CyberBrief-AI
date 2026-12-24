import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { UserDetail } from "@/components/admin/user-detail";
import { AdminShell } from "@/components/admin/shell";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-content";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

type AdminPageProps = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: AdminPageProps): Promise<Metadata> {
  const { locale } = await params;
  const { admin } = getDictionary(locale);

  return privatePageMetadata(admin.users.editTitle, admin.users.description);
}

export default function Page({ params }: AdminPageProps) {
  // `id` n'est connu qu'à la requête : sa lecture reste sous Suspense.
  return (
    <Suspense fallback={<DashboardSkeleton label="…" />}>
      <UserPage params={params} />
    </Suspense>
  );
}

async function UserPage({ params }: AdminPageProps) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);

  return (
    <AdminShell
      locale={locale}
      dict={dict}
      current="users"
      title={dict.admin.users.editTitle}
      description={dict.admin.users.description}
    >
      <UserDetail locale={locale} dict={dict} params={params} />
    </AdminShell>
  );
}
