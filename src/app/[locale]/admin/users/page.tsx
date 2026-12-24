import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AdminShell } from "@/components/admin/shell";
import { AdminUserList } from "@/components/admin/user-list";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/users">): Promise<Metadata> {
  const { locale } = await params;
  const { admin } = getDictionary(locale);

  return privatePageMetadata(admin.users.title, admin.users.description);
}

export default async function Page({ params, searchParams }: PageProps<"/[locale]/admin/users">) {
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
      title={dict.admin.users.title}
      description={dict.admin.users.description}
    >
      <AdminUserList locale={locale} dict={dict} searchParams={searchParams} />
    </AdminShell>
  );
}
