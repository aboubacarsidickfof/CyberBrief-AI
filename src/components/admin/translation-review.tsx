import "server-only";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PrepareTranslation, TranslationForm } from "@/components/admin/translation-form";
import { linkClassName } from "@/components/auth/form-styles";
import { FormAlert } from "@/components/auth/form-alert";
import { StatePanel } from "@/components/content/state-panel";
import { Badge } from "@/components/ui/badge";
import { requireAdmin } from "@/lib/auth/dal";
import { adminArticlePath, adminTranslationPath, articlePath } from "@/lib/content/paths";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/types";
import { UUID_PATTERN } from "@/lib/validation/admin";
import { toTranslationFormValues } from "@/lib/validation/admin-translations";
import { computeSourceFingerprint } from "@/server/admin/translation";
import { createTranslationRepository } from "@/server/admin/translation-repository";

type TranslationReviewProps = { locale: Locale; dict: Dictionary; id: string };

export async function TranslationReview({ locale, dict, id }: TranslationReviewProps) {
  // Avant toute lecture en `service_role`.
  await requireAdmin(locale, adminTranslationPath(locale, id));

  if (!UUID_PATTERN.test(id)) {
    notFound();
  }

  const repository = await createTranslationRepository();
  const [article, existing] = repository
    ? await Promise.all([repository.getArticle(id), repository.getTranslation(id)])
    : [];

  if (article?.status === "not_found") {
    notFound();
  }

  if (article?.status !== "ok" || existing?.status !== "ok") {
    return (
      <StatePanel
        tone="error"
        title={dict.admin.unavailableTitle}
        text={dict.admin.unavailableText}
      />
    );
  }

  const source = article.article;
  const { translation } = existing;
  const copy = dict.admin.translation;
  const fingerprint = computeSourceFingerprint(source);
  const isPublished = translation?.status === "published";
  const canPrepare = !isPublished && source.status !== "rejected" && source.status !== "archived";

  return (
    <div className="space-y-8">
      <header className="space-y-4">
        <Link
          href={adminArticlePath(locale, source.id)}
          className="text-muted hover:text-foreground inline-flex items-center gap-1.5 text-sm transition-colors"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {copy.back}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-balance break-words sm:text-3xl">
          {copy.title}
        </h1>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <Badge tone={translation && !isPublished ? "accent" : "neutral"}>
            {translation ? copy.status[translation.status] : copy.none}
          </Badge>
          {isPublished && source.status === "published" ? (
            <Link href={articlePath("en", source.slug)} className={linkClassName}>
              {copy.viewPublic}
            </Link>
          ) : null}
        </div>
      </header>

      {translation && translation.source_fingerprint !== fingerprint ? (
        <FormAlert tone="info">{copy.staleHint}</FormAlert>
      ) : null}

      {canPrepare ? (
        <PrepareTranslation
          articleId={source.id}
          version={translation?.updated_at ?? ""}
          copy={copy}
          cancel={dict.admin.review.cancel}
        />
      ) : null}

      {translation ? (
        <TranslationForm
          articleId={source.id}
          version={translation.updated_at}
          isPublished={isPublished}
          sourceFingerprint={fingerprint}
          french={toTranslationFormValues(source)}
          values={toTranslationFormValues(translation)}
          copy={copy}
          reviewCopy={dict.admin.review}
        />
      ) : null}
    </div>
  );
}
