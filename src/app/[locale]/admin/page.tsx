import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AdminArticleList } from "@/components/admin/article-list";
import { ContentPageHeader } from "@/components/content/page-header";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-content";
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
    <main id="main" className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
        <ContentPageHeader
          eyebrow={dict.admin.eyebrow}
          title={dict.admin.title}
          description={dict.admin.description}
        />
        <div className="mt-8">
          <Suspense fallback={<DashboardSkeleton label={dict.admin.loading} />}>
            <AdminArticleList locale={locale} dict={dict} searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
