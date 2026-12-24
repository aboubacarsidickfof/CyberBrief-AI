# Relecture et publication des articles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** un administrateur relit, corrige, publie, rejette ou dépublie un article depuis `/{locale}/admin`.

**Architecture:** cœur pur testé avec des mocks (`src/server/admin/review.ts`), dépôt Supabase lié à la session, Server Action, puis pages serveur avec un formulaire client.

**Tech Stack:** Next.js 16.5, React 19, Zod 4, Supabase, `tsx`.

**Spec:** `docs/superpowers/specs/2026-12-24-relecture-articles-design.md`

## Global Constraints

- Aucune nouvelle dépendance ni migration. Toute chaîne d'interface existe en `fr` et `en`.
- Articles écrits avec la session admin (RLS) ; `service_role` réservé à `admin_logs`.

## Review Focus

- Deux administrateurs enregistrent le même article : le second reçoit `conflict`, rien n'est écrasé.
- Saisie invalide : message sur le champ, saisie conservée.
- Ligne de référence sans URL `https` : erreur, pas de perte silencieuse.
- Journal indisponible : aucune modification.
- Source anglaise, texte français : signalé sur `/en`, normal sur `/fr`.

### Task 1: Cœur de relecture

**Files:** Create `src/lib/validation/admin.ts`, `src/server/admin/review.ts`, `src/lib/content/language.ts`, `scripts/verify-admin.mts` ; Modify `package.json`, `src/server/queries/news.ts`, `src/components/content/article-views.tsx`

**Interfaces — Produces:** `parseReviewForm(formData)`, `parseAdminFilters(params)`, `allowedIntents(status)`, `toFormValues(article)`, `reviewArticle(request, deps)`, `resolveContentLanguage(locale, translated)`

- [ ] Écrire les contrôles (transitions, champs, conflit, journal, langue) et les voir échouer : `npm run verify:admin`
- [ ] Implémenter jusqu'au vert

### Task 2: Accès, dépôt et action

**Files:** Create `src/server/admin/repository.ts`, `src/server/queries/admin-articles.ts`, `src/server/actions/admin-articles.ts` ; Modify `src/lib/auth/dal.ts`, `src/lib/auth/paths.ts`, `src/lib/content/paths.ts`

**Interfaces — Consumes:** Task 1. **Produces:** `reviewArticleAction(state, formData)`, `listAdminArticles(filters)`, `getAdminArticle(id)`, `adminPath(locale)`, `adminArticlePath(locale, id)`, `requireAdmin(locale, nextPath)`

- [ ] Contrôles sur les chemins et la garde `/admin`, puis implémentation, `npm run typecheck`

### Task 3: Pages

**Files:** Create `src/app/[locale]/admin/page.tsx`, `src/app/[locale]/admin/articles/[id]/page.tsx`, `src/components/admin/*` ; Modify `src/messages/*.json`, `src/components/dashboard/dashboard-content.tsx`

- [ ] Liste filtrable, fiche, formulaire ; `npm run check`

### Task 4: Vérification et documentation

- [ ] Parcours navigateur sur une base PostgreSQL locale jetable avec les vraies migrations
- [ ] README, ARCHITECTURE, SECURITY, DEPLOYMENT (premier administrateur), CHANGELOG, puis commit
