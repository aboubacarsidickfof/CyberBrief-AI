import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CategoryEditor } from "@/components/admin/category-editor";
import { AdminShell } from "@/components/admin/shell";
import { privatePageMetadata } from "@/lib/auth/metadata";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

type AdminPageProps = PageProps<"/[locale]/admin/categories/new">;

export async function generateMetadata({ params }: AdminPageProps): Promise<Metadata> {
  const { locale } = await params;
  const { admin } = getDictionary(locale);

  return privatePageMetadata(admin.categories.newTitle, admin.categories.newDescription);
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
      title={dict.admin.categories.newTitle}
      description={dict.admin.categories.newDescription}
    >
      <CategoryEditor locale={locale} dict={dict} />
    </AdminShell>
  );
}
