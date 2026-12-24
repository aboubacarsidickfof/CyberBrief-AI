import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AdminCategoryList } from "@/components/admin/category-list";
import { AdminShell } from "@/components/admin/shell";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

type AdminPageProps = PageProps<"/[locale]/admin/categories">;

export async function generateMetadata({ params }: AdminPageProps): Promise<Metadata> {
  const { locale } = await params;
  const { admin } = getDictionary(locale);

  return privatePageMetadata(admin.categories.title, admin.categories.description);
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
      current="categories"
      title={dict.admin.categories.title}
      description={dict.admin.categories.description}
    >
      <AdminCategoryList locale={locale} dict={dict} />
    </AdminShell>
  );
}
