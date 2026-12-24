# Architecture — CyberBrief AI

Ce document décrit l'architecture cible et ce qui est réellement implémenté. Les éléments marqués **(planifié, Phase N)** ne sont pas encore développés.

> **Statut : Phases 1 à 6 livrées (automatisation n8n incluse).** L'application s'appuie sur un projet Supabase hébergé (PostgreSQL + RLS + Auth), le schéma complet est appliqué, l'authentification est opérationnelle, le centre de contenu localisé FR/EN avec son API publique `/api/v1` est en place, la couche IA (analyse structurée via OpenAI ou Ollama local, validation Zod, plafond mensuel, cache, écriture en `pending_review`) est implémentée et vérifiée avec des mocks, et l'automatisation n8n (webhooks HMAC anti-rejeu, anti-SSRF, ingestion idempotente, journalisation `automation_logs`, workflow versionné) est en place. L'administration reste prévue en Phase 7.

---

## 1. Vue d'ensemble

```text
                       ┌──────────────────────────────────────────────────┐
  Navigateur ─────────▶│  Next.js 16.5 — App Router                       │
  (installable)        │  • Pages /[locale]/... (Server Components)       │
                       │  • Server Actions (authentification, mutations)  │
                       │  • Route Handlers /api/v1/* (JSON versionné)     │
                       │  • src/proxy.ts (i18n, session Supabase, garde)  │
                       └───────┬──────────────────┬───────────────┬───────┘
                               │                  │               │
                    @supabase/ssr (serveur)   OpenAI API      Stripe (Phase 9)
                               │           (serveur seul)          │
                               ▼                  │               │
                ┌──────────────────────────────────┴──┐            │
                │  SUPABASE HÉBERGÉ                      │◀────────┘
                │  Auth · PostgreSQL + RLS · Storage     │
                └──────────────▲─────────────────────────┘
                               │ webhook signé HMAC + clé secrète (serveur)
                ┌──────────────┴─────────────────────────┐
                │  n8n (local puis VPS)                  │
                │  Gmail (label CYBER-NEWS) · RSS · NVD  │
                └────────────────────────────────────────┘
```

---

## 2. Principes d'architecture

1. **Le serveur décide** : les restrictions Premium, les rôles, la session et la publication sont contrôlés côté serveur (RLS + DAL + gardes applicatives), jamais uniquement dans l'interface.
2. **Séparation client / serveur** : les secrets vivent dans des modules `server-only`. Seules les variables `NEXT_PUBLIC_*` atteignent le navigateur.
3. **Données externes non fiables** : emails, flux RSS et pages web sont traités comme des données, jamais comme des instructions (défense contre l'injection de prompt).
4. **L'IA propose, l'humain dispose** : aucun contenu généré n'est publié sans validation dans l'administration (garanti aussi par des contraintes en base).
5. **Conventions Next.js 16.5** : `cacheComponents: true` + `partialPrefetching: true`, `proxy.ts` (ex-middleware), `generateStaticParams` obligatoire pour les segments racine dynamiques, `notFound()` pour les locales inconnues, `connection()` pour les Route Handlers dynamiques.
6. **API d'abord pour les intégrations** : n8n et les futurs clients mobiles passeront par `/api/v1/*`, découplés de l'interface.

---

## 3. Structure applicative

| Chemin                                                                    | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Statut                            |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| `src/app/[locale]/layout.tsx`                                             | Layout racine : `<html lang>`, polices Geist, métadonnées, lien d'évitement, `SiteHeader` (avec emplacements d'auth `Suspense`) et `SiteFooter`                                                                                                                                                                                                                                                                                                                                                            | Implémenté (Phases 2–3)           |
| `src/app/[locale]/page.tsx`                                               | Page d'accueil complète (design system, sections réelles, états vides honnêtes)                                                                                                                                                                                                                                                                                                                                                                                                                            | Implémenté (Phase 2)              |
| `src/app/[locale]/actualites`, `news` (+ `[slug]`)                        | Actualités localisées, fiche article (FR / EN), filtres GET                                                                                                                                                                                                                                                                                                                                                                                                                                                | Implémenté (Phase 4)              |
| `src/app/[locale]/recherche`, `search`                                    | Recherche plein texte localisée, noindex                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Implémenté (Phase 4)              |
| `src/app/[locale]/categories` (+ `[slug]`)                                | Catégories localisées et listes par catégorie                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Implémenté (Phase 4)              |
| `src/app/[locale]/vulnerabilites`, `vulnerabilities` (+ `[cveId]`)        | Liste et fiche de vulnérabilités enregistrées (FR / EN)                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Implémenté (Phase 4)              |
| `src/app/[locale]/connexion`, `login`                                     | Connexion (slug FR / EN), noindex                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Implémenté (Phase 3)              |
| `src/app/[locale]/inscription`, `signup`                                  | Inscription (slug FR / EN), noindex                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Implémenté (Phase 3)              |
| `src/app/[locale]/mot-de-passe-oublie`, `forgot-password`                 | Demande de réinitialisation, noindex                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Implémenté (Phase 3)              |
| `src/app/[locale]/reinitialiser-mot-de-passe`, `reset-password`           | Nouveau mot de passe (session de récupération requise), noindex                                                                                                                                                                                                                                                                                                                                                                                                                                            | Implémenté (Phase 3)              |
| `src/app/[locale]/tableau-de-bord`, `dashboard`                           | Espace personnel protégé (noindex), contenu dans `Suspense`. Favoris et historique : cœur `src/server/account/reading-list.ts` ; catégories suivies et suppression du compte : `src/server/account/settings.ts` ; alertes : `src/server/account/alerts-repository.ts`, envoi par la fonction SQL `notify_article_alerts` appelée dans `src/server/admin/review.ts`, requêtes `src/server/queries/reading-list.ts`, actions `src/server/actions/reading-list.ts`, `src/components/dashboard/*`              | Implémenté (Phase 3)              |
| `src/server/billing/*`                                                    | Abonnements : règles sans réseau (`billing.ts`), accès à Stripe (`stripe.ts`), écriture en `service_role` (`store.ts`) ; pages dans `src/components/billing/*`                                                                                                                                                                                                                                                                                                                                             |
| `src/server/email/*`                                                      | E-mails d'alerte : passage d'envoi et message sans réseau (`alert-emails.ts`, `message.ts`), appel à Resend (`resend.ts`), réservation des envois en `service_role` (`store.ts`). Déclenché par n8n                                                                                                                                                                                                                                                                                                        |
| `src/app/[locale]/auth/callback/route.ts`                                 | Retour des liens Supabase (`code` PKCE ou `token_hash` + `type`), redirections 307 `no-store`                                                                                                                                                                                                                                                                                                                                                                                                              | Implémenté (Phase 3)              |
| `src/app/globals.css` + assets de marque                                  | Design system (jetons, utilitaires, animations) ; `favicon.ico`, `icon.png`, `apple-icon.png`, `public/og-image.png`                                                                                                                                                                                                                                                                                                                                                                                       | Implémenté (Phase 2)              |
| `src/app/[locale]/not-found.tsx`                                          | 404 localisée (via `next/root-params`) pour les appels `notFound()` dans les pages                                                                                                                                                                                                                                                                                                                                                                                                                         | Implémenté                        |
| `src/app/global-not-found.tsx`                                            | 404 globale bilingue (document HTML complet) pour les URL sans route ; activée par `experimental.globalNotFound`                                                                                                                                                                                                                                                                                                                                                                                           | Implémenté                        |
| `src/app/api/v1/health/route.ts`                                          | Sonde de disponibilité                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Implémenté                        |
| `src/app/api/v1/articles[/slug]`, `categories`, `vulnerabilities[/cveId]` | Endpoints JSON publics de lecture (enveloppes, validation Zod, `no-store`)                                                                                                                                                                                                                                                                                                                                                                                                                                 | Implémenté (Phase 4)              |
| `src/app/api/v1/automation/ingest`, `logs`                                | Webhooks POST signés HMAC : ingestion normalisée + analyse (`maxDuration = 60`) et journalisation `automation_logs`                                                                                                                                                                                                                                                                                                                                                                                        | Implémenté (Phase 6)              |
| `src/proxy.ts`                                                            | Négociation de langue, redirection canonique des slugs de contenu, rafraîchissement de session, garde optimiste de l'espace personnel                                                                                                                                                                                                                                                                                                                                                                      | Implémenté (Phases 1–4)           |
| `src/lib/env.ts` / `env.server.ts`                                        | Validation Zod des variables d'environnement                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Implémenté                        |
| `src/lib/i18n/*` + `src/messages/*.json`                                  | Configuration et dictionnaires d'interface (dont bloc `auth`)                                                                                                                                                                                                                                                                                                                                                                                                                                              | Implémenté (Phases 1–3)           |
| `src/lib/auth/paths.ts`, `actions.ts`, `dal.ts`, `metadata.ts`            | Routes d'auth, Server Actions, accès session/identité serveur, métadonnées noindex                                                                                                                                                                                                                                                                                                                                                                                                                         | Implémenté (Phase 3)              |
| `src/lib/content/*`, `src/lib/seo.ts`                                     | Chemins localisés (`paths.ts`, `canonicalContentPath`), formatage/structure défensifs, métadonnées canoniques/hreflang/OG                                                                                                                                                                                                                                                                                                                                                                                  | Implémenté (Phase 4)              |
| `src/lib/api/*`                                                           | Enveloppes JSON, erreurs typées (`apiError`, `apiValidationError`, `apiNotFound`, `apiUnauthorized`, `apiPayloadTooLarge`, `apiServiceUnavailable`), sérialiseurs publics, contrôle commun des webhooks (`automation-webhook.ts`)                                                                                                                                                                                                                                                                          | Implémenté (Phases 4–6)           |
| `src/lib/validation/*`                                                    | Schémas Zod d'authentification et de contenu (paramètres de pages et d'API, bornes, dates, locales)                                                                                                                                                                                                                                                                                                                                                                                                        | Implémenté (Phases 3–4)           |
| `src/server/queries/*`                                                    | Requêtes serveur RLS sur contenu publié (`news`, `categories`, `vulnerabilities`)                                                                                                                                                                                                                                                                                                                                                                                                                          | Implémenté (Phase 4)              |
| `src/components/content/*`                                                | Vues partagées (listes, fiches article/CVE, recherche, catégories, filtres, pagination, squelettes, états vides)                                                                                                                                                                                                                                                                                                                                                                                           | Implémenté (Phase 4)              |
| `src/lib/validation/auth.ts`                                              | Schémas Zod et codes de rétroaction des formulaires d'authentification                                                                                                                                                                                                                                                                                                                                                                                                                                     | Implémenté (Phase 3)              |
| `src/lib/supabase/*`                                                      | Configuration partagée, client navigateur, client serveur lié aux cookies, client admin `server-only`                                                                                                                                                                                                                                                                                                                                                                                                      | Implémenté (Phase 3)              |
| `src/components/auth/*`                                                   | Formulaires, champs accessibles, alertes, en-tête authentifié, déconnexion                                                                                                                                                                                                                                                                                                                                                                                                                                 | Implémenté (Phase 3)              |
| `src/components/dashboard/*`                                              | Contenu de l'espace personnel et squelette de chargement                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Implémenté (Phase 3)              |
| `src/components/brand`, `ui`, `layout`, `home`, `i18n`                    | Logo, primitives UI, en-tête/pied de page, sections d'accueil, sélecteur de langue                                                                                                                                                                                                                                                                                                                                                                                                                         | Implémenté (Phase 2)              |
| `scripts/verify-database.mjs`                                             | Matrice de vérification base + RLS (`npm run verify:db`)                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Implémenté (Phase 3)              |
| `scripts/verify-automation.mts`                                           | Vérification de l'automatisation n8n avec mocks (`npm run verify:automation`)                                                                                                                                                                                                                                                                                                                                                                                                                              | Implémenté (Phase 6)              |
| `src/lib/ai/*`                                                            | Prompts versionnés, schémas Zod stricts, nettoyage défensif, empreintes, coûts, client OpenAI `server-only`                                                                                                                                                                                                                                                                                                                                                                                                | Implémenté (Phase 5)              |
| `src/lib/automation/*`                                                    | HMAC et anti-rejeu, lecture bornée du corps, schémas Zod d'ingestion et de journaux                                                                                                                                                                                                                                                                                                                                                                                                                        | Implémenté (Phase 6)              |
| `src/lib/security/url-verification.ts`                                    | Vérification anti-SSRF des URL sources (DNS, plages privées, redirections, timeout, taille)                                                                                                                                                                                                                                                                                                                                                                                                                | Implémenté (Phase 6)              |
| `src/server/ai/*`                                                         | Orchestration testable (`analyze.ts`), dépôt Supabase `service_role`, câblage serveur (`analyze-source.ts`)                                                                                                                                                                                                                                                                                                                                                                                                | Implémenté (Phase 5)              |
| `src/server/automation/*`                                                 | Ingestion idempotente et journaux testables (`ingest.ts`, `logs.ts`), dépôt Supabase `service_role` (`repository.ts`), câblage serveur (`service.ts`)                                                                                                                                                                                                                                                                                                                                                      | Implémenté (Phase 6)              |
| `src/app/[locale]/admin/*`                                                | Relecture des articles : liste et fiche (`src/components/admin/*`). Cœur testable `src/server/admin/review.ts`, saisie `src/lib/validation/admin.ts`, action `src/server/actions/admin-articles.ts` Sources (`src/server/admin/sources.ts`) et suivi (`src/server/queries/admin-monitoring.ts`). Traductions (`src/server/ai/translate.ts`, `src/server/admin/translation.ts`), utilisateurs (`users.ts`) et catégories (`categories.ts`). Coût du mois partagé avec le plafond : `src/server/ai/usage.ts` | Tranches 1 et 2 livrées (Phase 7) |
| `src/server/security/*`                                                   | Limitation des abus : règles et essais (`rate-limit.ts`, sans réseau), accès à la base et aux en-têtes (`limits.ts`). Le module anti-SSRF est dans `url-verification.ts`                                                                                                                                                                                                                                                                                                                                   | Actif                             |
| `automation/n8n/*`                                                        | Workflow n8n exporté (RSS → signature HMAC → ingestion) et documentation des webhooks                                                                                                                                                                                                                                                                                                                                                                                                                      | Implémenté (Phase 6)              |

### Organisation des slugs localisés

Les pages publiques de contenu et les pages d'authentification existent comme segments directs sous `src/app/[locale]/` (un dossier par slug FR/EN, le slug de mauvaise langue redirigeant vers le slug canonique). Les futures sections d'administration et les sous-pages du tableau de bord suivront la même convention de slugs localisés :

```text
src/app/[locale]/
├─ actualites|news/, recherche|search/, categories/, vulnerabilites|vulnerabilities/   # Implémenté (Phase 4)
├─ connexion|login/, inscription|signup/, ...                                          # Implémenté (Phase 3)
├─ admin/               # articles, validation IA, categories, sources, utilisateurs, abonnements,
│                       # traductions, journaux, automatisations, erreurs IA — Phase 7
└─ tableau-de-bord|dashboard/ (ma-veille|my-feed, favoris|bookmarks, historique|history, reglages|settings, alertes|alerts, notifications — Phase 8)
```

---

## 4. Rendu et cache (Next.js 16.5)

- `cacheComponents: true` et `partialPrefetching: true` sont activés dans `next.config.ts`.
- Les données sont dynamiques par défaut ; on choisit explicitement ce qui est mis en cache avec `use cache` + `cacheLife` / `cacheTag`.
- `export const dynamic`, `revalidate`, `dynamicParams` et `runtime` **ne sont pas disponibles** avec Cache Components : ne pas les réintroduire.
- Les lectures de contenu (Supabase) se font dans des composants serveur encapsulés dans `<Suspense>` avec squelettes dédiés : la coquille de page reste pré-rendue et les données sont streamées à la requête. Aucun cache (`use cache`) n'est encore activé sur le contenu ; il pourra l'être avec des tags (`articles`, `article:<id>`) invalidés après publication.
- Les pages de liste, recherche et catégories lisent directement les paramètres de requête (`searchParams`) dans la partie dynamique sous `<Suspense>`, via des formulaires GET natifs ; aucune donnée dynamique n'est lue hors frontière.
- Conséquence documentée de Cache Components : un `notFound()` levé pendant le rendu streamé (fiche article/catégorie/CVE absente) renvoie un statut HTTP 200 avec l'interface 404 localisée et `<meta name="robots" content="noindex">` ; les routes inconnues hors flux restent en 404. Un identifiant CVE mal formé ou une fiche absente est traité de la même façon côté page, et en `404 not_found` côté API.
- **Lecture de session** : les pages et le layout qui lisent la session encapsulent l'appel dans une frontière `<Suspense>` (`HeaderAuth`, `DashboardContent`, `AuthContent`) pour préserver le rendu statique partiel du reste de la page.
- Les Route Handlers dynamiques (`GET` et `POST`) appellent `await connection()` pour forcer un rendu à la requête (`/api/v1/health`, `/auth/callback`, `/api/v1/automation/*`) ; le webhook d'ingestion déclare `maxDuration = 60` pour laisser le temps à l'analyse IA. `runtime` n'est pas exporté (Cache Components impose le runtime Node.js).
- `generateStaticParams` doit retourner au moins une valeur pour chaque paramètre racine (`locales` pour `[locale]`).
- Les paramètres racine sont accessibles partout côté serveur via `next/root-params`.

### Routage multilingue

- Segment racine `[locale]`, locale par défaut `fr`, locales actives `fr` et `en`.
- `src/proxy.ts` redirige `/` et tout chemin non préfixé vers `/{locale}/...` :
  1. cookie `NEXT_LOCALE` (choix explicite) ;
  2. en-tête `Accept-Language` (fonction pure `negotiateLocale`) ;
  3. `fr` par défaut.
- Le proxy exclut `/api/*`, `/_next/static/*`, `/_next/image/*` et les fichiers statiques.
- **Routes localisées** : chaque route de contenu, d'authentification et le tableau de bord existent sous leurs deux slugs (`/fr/actualites` ↔ `/en/news`, `/fr/connexion` ↔ `/en/login`, etc.). Le slug de la mauvaise langue redirige en 307 vers le slug canonique de la langue courante ; pour le contenu, le proxy (`canonicalContentPath()` dans `src/lib/content/paths.ts`) applique la redirection en conservant la chaîne de requête (filtres, recherche, pagination), par exemple `/fr/news?category=network` → `/fr/actualites?category=network`.
- **Ajouter une langue** : compléter `locales` et les libellés dans `src/lib/i18n/config.ts`, ajouter `src/messages/<code>.json`, l'enregistrer dans `dictionaries.ts`, ajouter la langue et ses catégories en base (`languages`, `category_translations`), et compléter `authRoutes` dans `src/lib/auth/paths.ts`.
- **Contenu éditorial** : la table `articles` conserve le contenu original (`original_locale`) ; `article_translations` porte une traduction par langue, gérée indépendamment. Les identifiants CVE, noms propres et termes techniques ne sont jamais traduits.

---

## 5. Authentification (Phase 3)

### Composants et responsabilités

| Module                       | Rôle                                                                                                                                                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/supabase/config.ts` | Configuration publique (`url`, `publishableKey`), options de cookies partagées (`getSupabaseCookieOptions()` : `httpOnly`, `SameSite=Lax`, `Secure` si `NEXT_PUBLIC_APP_URL` est en HTTPS, `path: "/"`) |
| `src/lib/supabase/server.ts` | `createServerClient` (`@supabase/ssr`) lié aux cookies de la requête (Server Components, Server Actions, Route Handlers)                                                                                |
| `src/lib/supabase/client.ts` | `createBrowserClient` disponible pour de futurs besoins navigateur ; **non utilisé** pour l'authentification actuelle                                                                                   |
| `src/lib/supabase/admin.ts`  | `createSupabaseAdminClient()` (`server-only`, clé `SUPABASE_SECRET_KEY`) réservé aux webhooks, scripts et tâches d'administration. Non utilisé par le parcours utilisateur                              |
| `src/lib/auth/paths.ts`      | Table `authRoutes` (slugs FR/EN), `authPath()`, `authCallbackPath()`, `withNextParam()`, `isProtectedPath()`, `sanitizeNextPath()`                                                                      |
| `src/lib/auth/actions.ts`    | Server Actions `signUpAction`, `loginAction`, `forgotPasswordAction`, `resetPasswordAction`, `signOutAction` (validation Zod, mapping des erreurs, redirections)                                        |
| `src/lib/auth/dal.ts`        | DAL `server-only` : `getCurrentUser()` (mémoïsé par requête, `getClaims()` + profil + rôle), `requireUser()`, `requireAdmin()` (administration)                                                         |
| `src/lib/auth/metadata.ts`   | Métadonnées `noindex, nofollow` des pages privées                                                                                                                                                       |
| `src/lib/validation/auth.ts` | Schémas Zod (`email`, politique de mot de passe, nom affiché, confirmation, `next`, `locale`) et codes de rétroaction traduits                                                                          |
| `src/proxy.ts`               | Rafraîchissement des cookies Supabase et garde optimiste de l'espace personnel                                                                                                                          |

### Flux d'une requête authentifiée

```text
Requête GET /fr/tableau-de-bord
        │
        ▼
src/proxy.ts
  ├─ pas de cookie sb-*-auth-token ──▶ 307 /fr/connexion?suivant=/fr/tableau-de-bord
  ├─ cookie présent ──▶ getClaims() ──▶ cookies rafraîchis propagés (Set-Cookie, Cache-Control)
  │                       └─ jeton invalide ──▶ 307 vers la connexion (cookies nettoyés reportés)
  └─ session valide ──▶ requête transmise
        │
        ▼
src/app/[locale]/tableau-de-bord/page.tsx
  └─ <Suspense><DashboardContent /></Suspense>
        └─ requireUser(locale, next) ──▶ getCurrentUser() ──▶ getClaims()
              └─ sub absent ──▶ redirect /fr/connexion?suivant=…
              └─ profil + rôle lus en base (RLS : sa propre ligne)
```

### Flux des Server Actions

- **Inscription** (`signUpAction`) : validation Zod → `supabase.auth.signUp({ email, password, options: { data: { display_name, locale }, emailRedirectTo } })` où `emailRedirectTo` pointe vers `/{locale}/auth/callback?next=…` (validé). Le trigger PostgreSQL `handle_new_user()` crée profil, rôle `free`, préférences et abonnement `free`/`active`. Une adresse déjà existante renvoie la même réponse générique qu'un succès (anti-énumération).
- **Connexion** (`loginAction`) : validation Zod → `signInWithPassword` → redirection vers le `suivant` validé ou le tableau de bord ; erreurs génériques (`invalid_credentials`), compte non confirmé distingué (`email_not_confirmed`), limitation de débit signalée (`rate_limited`).
- **Mot de passe oublié** (`forgotPasswordAction`) : `resetPasswordForEmail` avec `redirectTo` vers le callback ; réponse générique dans tous les cas (hors limitation de débit).
- **Réinitialisation** (`resetPasswordAction`) : exige une session de récupération (`getClaims()` avec `sub`), `updateUser({ password })`, puis `signOut({ scope: "global" })` et redirection vers la connexion avec notice.
- **Déconnexion** (`signOutAction`) : `signOut()` puis redirection vers la connexion avec notice.

### Callback `/{locale}/auth/callback`

Route Handler `GET` (`await connection()`), toujours en `307` avec `Cache-Control: no-store` :

1. Si un paramètre `error` est présent → connexion avec `?etat=lien-invalide`.
2. Si `code` est présent → `exchangeCodeForSession(code)` (flux PKCE, navigateur ayant initié la demande).
3. Sinon si `token_hash` et `type` sont présents et que `type` appartient à `signup`, `invite`, `magiclink`, `recovery`, `email_change`, `email` → `verifyOtp({ token_hash, type })`.
4. En cas de succès → redirection vers `next` validé par `sanitizeNextPath()` (repli : tableau de bord de la locale).
5. Toute autre combinaison, erreur ou exception → connexion avec `?etat=lien-invalide`.

### Notices et paramètres d'URL

- `?suivant=` (connexion, inscription) : chemin interne de retour, validé par `sanitizeNextPath()` (même locale, pas de schéma, pas de `//`, pas d'antislash, pas de caractères de contrôle, 512 caractères maximum).
- `?next=` (callback) : même validation.
- `?etat=` (connexion) : `deconnexion`, `mot-de-passe-modifie`, `email-confirme`, `lien-invalide` ; toute valeur inconnue est ignorée.

### Limites connues

- Les e-mails réels (confirmation d'inscription, réinitialisation) dépendent de la configuration **Authentication > URL Configuration** et d'un **SMTP personnalisé** dans le Dashboard Supabase. Sans cela, le service d'e-mail intégré peut renvoyer `429 over_email_send_rate_limit` et les liens retombent sur la Site URL si les Redirect URLs ne sont pas autorisées (voir [DEPLOYMENT.md](DEPLOYMENT.md)).
- Le flux PKCE `?code=` est implémenté côté callback mais son test automatisé nécessite un vrai parcours e-mail ; les parcours `token_hash` (confirmation d'inscription et récupération) ont été vérifiés en E2E via les liens générés par l'API admin.
- La limitation des abus ne couvre pas les appels directs à Supabase Auth avec la clé publique.

---

## 6. Accès aux données

- `src/lib/supabase/server.ts` : client lié à la session, utilisé par les Server Components, Server Actions et Route Handlers. Toutes les requêtes respectent la RLS.
- `src/lib/supabase/admin.ts` : client à clé secrète (`server-only`), réservé aux webhooks et tâches d'administration après vérification d'autorisation.
- `src/lib/auth/dal.ts` : seul point d'accès à l'identité courante côté application ; utilise `getClaims()` (jeton vérifié) puis lit `profiles` et `user_roles` sous RLS. Un rôle absent ou inconnu retombe sur `free`.
- Toutes les tables ont la **RLS activée** (24 tables). Les rôles sont stockés dans `user_roles` (jamais dans les métadonnées modifiables par l'utilisateur).
- Les Server Actions et Route Handlers revérifient toujours l'authentification et le rôle côté serveur, indépendamment du proxy.
- Voir [DATABASE.md](DATABASE.md) pour le schéma complet et la matrice RLS.

### Centre de contenu et API publique (Phase 4)

| Module                                      | Rôle                                                                                                                                                                                                                        |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/server/queries/news.ts`                | Liste paginée/filtrable d'articles publiés (localisation FR/EN, repli original, catégories, recherche plein texte + traductions), fiche article et articles associés, detection de disponibilité de la base (`unavailable`) |
| `src/server/queries/categories.ts`          | Catégories actives localisées et fiche catégorie                                                                                                                                                                            |
| `src/server/queries/vulnerabilities.ts`     | Liste paginée/filtrable et fiche des vulnérabilités enregistrées (normalisation de l'identifiant, produits, correctifs, sources)                                                                                            |
| `src/lib/validation/content.ts`             | Schémas Zod des filtres de pages (`parseNewsFilters`, `parseVulnerabilityFilters`) et des requêtes API (`safeParseQuery`, dates, pagination, locale, slugs, CVE)                                                            |
| `src/lib/content/paths.ts`                  | Table `contentRoutes` (slugs FR/EN), `newsPath`, `articlePath`, `searchPath`, `categoryPath`, `vulnerabilitiesPath`, `vulnerabilityPath`, `canonicalContentPath`                                                            |
| `src/lib/content/format.ts`, `structure.ts` | Formatage des dates/durées, validation défensive des listes et liens (URL `https://`, rejet de `javascript:` etc.), lecture sûre des champs `jsonb`                                                                         |
| `src/lib/api/response.ts`, `serializers.ts` | Enveloppes de succès/erreur, `Cache-Control: no-store`, sérialisation publique (sans `validated_by`, `search_vector`, etc.)                                                                                                 |
| `src/lib/seo.ts`                            | Métadonnées `canonical`, `hreflang` (`fr`, `en`, `x-default`), Open Graph/Twitter par page                                                                                                                                  |
| `src/components/content/*`                  | Vues serveur partagées entre slugs FR/EN : listes, fiches, recherche, catégories, filtres GET, pagination, squelettes, états vides/erreur                                                                                   |
| `src/app/api/v1/*`                          | Route Handlers dynamiques (`await connection()`) pour `articles`, `articles/[slug]`, `categories`, `vulnerabilities`, `vulnerabilities/[cveId]`                                                                             |

Les pages n'affichent que des contenus publiés (`status = 'published'`) et respectent la RLS Premium ; la fiche article ne divulgue l'analyse approfondie qu'aux rôles `pro`, `business` et `admin` (session lue par `getCurrentUser()`). L'API suit le même principe. Détail du contrat JSON : [API.md](API.md).

---

## 7. Couche IA (Phase 5, livrée)

```text
Contenu source (extrait + URL + métadonnées)
        │
        ▼
[ Délimitation comme DONNÉES non fiables — balises à nonce ]
        │
        ▼
OpenAI Responses API (serveur seul, Structured Outputs, store: false, max_output_tokens)
        │
        ▼
JSON Schema strict ──► validation Zod ──► échec = retry borné puis statut `failed`
        │
        ▼
Nettoyage serveur (URL autorisées, CVE citées, listes, caractères de contrôle)
        │
        ▼
ai_analyses.status = completed (content.fingerprint, prompt_version, modèle, tokens, coût estimé)
        │
        ▼
articles.status = pending_review ──► (Phase 7) notification admin ──► validation humaine ──► published
```

- **Modules** :
  - `src/lib/ai/schemas.ts` : schémas Zod stricts par niveau (`quick_summary`, `technical_analysis`, `deep_analysis`) compatibles JSON Schema strict, et schéma d'entrée `analyzeSourceInputSchema` (URL source `https:` obligatoire, UUID, locale, bornes).
  - `src/lib/ai/prompts.ts` : `PROMPT_VERSION = "2026-12-18.1"`, prompt système (règles absolues, catégories fermées, barème de criticité) et prompt utilisateur encadrant toutes les données externes par `<<<DEBUT_DONNEES_NON_FIABLES:<nonce>>>>` / `<<<FIN_DONNEES_NON_FIABLES:<nonce>>>>`. Le nonce est généré côté serveur ; les pseudo-balises du contenu sont retirées et le contenu est borné à 12 000 caractères. Les tentatives suivantes ajoutent une note de correction serveur.
  - `src/lib/ai/client.ts` (`server-only`) : sélection du fournisseur (`AI_PROVIDER=openai|ollama`). En mode `openai`, SDK `openai` (`responses.parse` + `zodTextFormat`), `store: false`, `maxRetries: 0`, timeout configurable ; sans `OPENAI_API_KEY`, aucun client n'est créé. En mode `ollama`, client local sans clé API.
  - `src/lib/ai/ollama.ts` : adaptateur Ollama (`POST /api/chat`, `format` JSON Schema issu de `z.toJSONSchema`, `stream: false`, `num_predict`, timeout par `AbortSignal`, analyse de `message.content`, tokens `prompt_eval_count`/`eval_count`) ; module sans `server-only` avec `fetch` injectable pour les tests.
  - `src/lib/ai/sanitize.ts` : nettoie les textes (caractères de contrôle, longueurs, listes dédupliquées), ne conserve que les références dont l'URL `https:` figure dans l'URL source ou dans le contenu fourni, ne garde que les CVE littéralement citées dans la source, force `technical_analysis`/`deep_analysis` à `null` hors du niveau demandé et masque les secrets dans les messages d'erreur.
  - `src/lib/ai/fingerprint.ts` : normalisation d'URL (HTTPS, sans ancre ni paramètres de suivi), empreinte SHA-256 (URL + titre + résumé + contenu + niveau + modèle + version de prompt), hash d'URL, slug d'article lisible suffixé par l'empreinte.
  - `src/lib/ai/pricing.ts` : estimation du coût en USD à partir des tokens et des tarifs configurés (`OPENAI_INPUT_PRICE_PER_MTOK`, `OPENAI_OUTPUT_PRICE_PER_MTOK`), arrondie à 6 décimales.
  - `src/lib/ai/types.ts` : interface `AiClient` pour l'injection de dépendances.
  - `src/server/ai/analyze.ts` : orchestration pure et testable (`analyzeSource(input, deps)`), sans import `server-only` ni accès direct à l'environnement. Résultats typés : `invalid_input`, `unavailable`, `budget_exceeded`, `cached`, `duplicate`, `failed`, `analyzed`.
  - `src/server/ai/repository.ts` (`server-only`) : dépôt Supabase `service_role` (lecture du coût mensuel, recherche de cache via `content->>fingerprint`, recherche d'article par URL source, catégorie, slug, insertion `ai_analyses` puis `articles`, liaison article/catégorie).
  - `src/server/ai/analyze-source.ts` (`server-only`) : câblage réel (environnement + client configuré + dépôt) appelé par le webhook d'ingestion (Phase 6). En mode `ollama`, le modèle est `OLLAMA_MODEL`, les tarifs sont forcés à `0` et le plafond mensuel reste vérifié par prudence.
- `deep_analysis` (les deux ; article marqué `is_premium = true`).
- **Sortie structurée** : titre, résumé, catégorie, criticité, analyse technique, analyse approfondie, impacts potentiels, publics concernés, recommandations défensives, **faits confirmés / hypothèses / inconnues**, glossaire, références, identifiants CVE.
- **Maîtrise des coûts et des doublons** : aucun appel si le plafond mensuel `OPENAI_MONTHLY_BUDGET_USD` est atteint ou dépassé (somme des coûts estimés du mois, 5 000 dernières lignes), si une analyse `completed` liée à un article porte déjà la même empreinte (cache), ou si un article existe déjà pour la même URL source normalisée. Les tokens, le modèle, la version de prompt et le coût estimé sont journalisés dans `ai_analyses`, cumulés sur toutes les réponses reçues, y compris non conformes. Un appel interrompu (timeout, erreur réseau) ne renvoie pas ses tokens et n'est donc pas compté.
- **Aucune publication automatique** : une analyse réussie crée une ligne `ai_analyses` (`completed`) puis un article `pending_review` avec `published_at`, `created_by`, `validated_by` et `validated_at` à `null`. En cas d'échec après `OPENAI_MAX_ATTEMPTS`, seule une ligne `ai_analyses` en `failed` est écrite, sans article. Si l'insertion de l'article échoue, l'analyse est marquée `failed` avec le message d'erreur assaini.
- **Pas de migration supplémentaire** : l'empreinte de cache est stockée dans `ai_analyses.content.fingerprint` (objet `jsonb` déjà existant) et filtrée par PostgREST via `content->>fingerprint` (vérifié sur le projet hébergé). Une colonne indexée dédiée pourra être ajoutée si le volume l'exige.
- **Déclencheur** : seule la route signée `POST /api/v1/automation/ingest` (Phase 6) appelle `analyzeSource()` ; l'administration (Phase 7) pourra aussi le faire. Aucune route publique ne lance d'analyse. La vérification `npm run verify:ai` (151 contrôles, dont l'adaptateur Ollama avec `fetch` simulé) utilise uniquement des mocks.
- **Détection de doublons** : hash d'URL canonique et empreinte de contenu en Phase 5 ; `ingest_items.external_id` et `url_hash` sont exploités par l'ingestion en Phase 6 (idempotence sur `url_hash`).

---

## 8. Automatisation (Phase 6, livrée)

```text
Gmail (label CYBER-NEWS) ─┐
Flux RSS / API éditeurs  ─┼─▶ n8n : extraction, normalisation
NVD / CISA KEV           ─┘        │
                                    ▼
                         Vérification d'URL (HTTPS, anti-SSRF)
                                    │
                                    ▼
                         Déduplication (ingest_items)
                                    │
                                    ▼
                POST /api/v1/automation/ingest (HMAC SHA-256 + horodatage)
                                    │
                                    ▼
                    Analyse IA → articles.status = pending_review
                                    │
                                    ▼
                    Notification admin → validation humaine → publication
                                    │
                                    ▼
                             Diffusion newsletter
```

- **Modules** :
  - `src/lib/automation/hmac.ts` : en-têtes `X-CyberBrief-Timestamp` (Unix secondes) et `X-CyberBrief-Signature` (HMAC SHA-256 hexadécimal de `${timestamp}.${corps brut}`, préfixe `sha256=` accepté), tolérance anti-rejeu ±300 s, comparaison `timingSafeEqual`.
  - `src/lib/automation/webhook.ts` : lecture du corps brut en flux, interrompue dès dépassement de la limite (`128 Ko` ingestion, `32 Ko` journaux) et refus UTF-8 invalide.
  - `src/lib/automation/schemas.ts` : schémas Zod stricts fermés (aucun champ inconnu) et résolution du niveau d'analyse (`technical_analysis` pour avis/vulnérabilités/rapports, `quick_summary` pour les actualités, `deep_analysis` uniquement explicite).
  - `src/lib/security/url-verification.ts` : vérification anti-SSRF (HTTPS port 443 sans identifiants, hôtes locaux/internes bloqués, résolution DNS puis refus des adresses privées/boucle locale/lien-local/métadonnées/multicast/réservées IPv4 et IPv6, redirections manuelles plafonnées à 3 et revalidées, timeout 8 s, réponse bornée à 1 Mo) ; `fetch`/`lookup` injectables.
  - `src/lib/api/automation-webhook.ts` : contrôle commun des webhooks (secret serveur, lecture bornée, vérification HMAC puis parsing JSON).
  - `src/server/automation/ingest.ts` : cœur testable de l'ingestion (source active, normalisation d'URL + `url_hash`, idempotence, reprise d'un échec, `ingest_items` en `processing`, appel `analyzeSource()`, statuts finaux `processed`/`duplicate`/`failed`, gestion budget/entrée invalide/indisponible).
  - `src/server/automation/logs.ts` : cœur testable de `automation_logs` (validation Zod, vérification d'existence des références optionnelles).
  - `src/server/automation/repository.ts` (`server-only`) : dépôt Supabase `service_role` (source par slug, `ingest_items` par `url_hash`, insertion/mise à jour, existence article/élément ingéré, insertion des journaux avec code d'unicité `23505`).
  - `src/server/automation/service.ts` (`server-only`) : câblage réel dépôt + `verifyExternalUrl` + `analyzeSource()`.
  - `src/app/api/v1/automation/ingest/route.ts` (`maxDuration = 60`) et `logs/route.ts` : Route Handlers `POST` dynamiques (`await connection()`), réponses `200`/`201`/`400`/`401`/`413`/`503`, `Cache-Control: no-store`.
  - `automation/n8n/cyberbrief-rss-to-ingest.json` et `automation/n8n/README.md` : workflow n8n importable (planification → flux RSS → normalisation + signature HMAC → `POST /api/v1/automation/ingest`), livré inactif et sans secret, avec contrat des webhooks, prérequis Docker, exemple SQL de source et variantes Gmail/NVD/KEV.
  - `scripts/verify-automation.mts` : vérification dédiée avec dépôts, `fetch` et `lookup` simulés.
- **Idempotence et reprise** : `ingest_items.url_hash` (unique en base) déduplique sur l'URL normalisée (sans paramètres de suivi) ; un doublon déjà traité renvoie `status: "duplicate"` sans vérification réseau ni appel IA. Un élément `failed` rejoué est repris avec `attempts` incrémenté, de même qu'un élément resté en `processing` plus de 15 minutes (traitement interrompu) ; la réservation est conditionnée au statut et à `attempts` pour qu'une seule requête concurrente le reprenne. Un article n'est créé que par `analyzeSource()`, toujours en `pending_review`.
- **Journalisation** : `automation_logs` est en écriture `service_role` uniquement ; chaque entrée porte `runId`, `workflowName`, `status` (`running`, `success`, `partial`, `failed`), étape, message, durée et références optionnelles vérifiées (source, élément ingéré, article).
- **Vérification sans réseau** : `npm run verify:automation` exécute **103/103 contrôles** avec des mocks (HMAC valide/altéré/expiré/secret absent, en-têtes, corps borné, schémas, adresses privées/publiques, DNS privé/mixte/en échec, redirections et plafond, timeout, taille de réponse, ingestion nominale/cache/doublon/course/reprise/source inconnue ou inactive/erreurs/URL refusée/budget, journaux). Aucun workflow n8n réel n'a été exécuté et aucune ligne n'a été écrite en base lors de cette vérification.
- Aucun workflow n8n réel n'a été exécuté, aucun secret de production configuré, aucune source créée en base ; aucune requête réseau sortante réelle n'a été effectuée lors de `npm run verify:automation`. Aucune migration supplémentaire n'est nécessaire pour la Phase 6 (`sources`, `ingest_items`, `automation_logs` existent depuis la Phase 3).

---

## 9. Sécurité

Voir [SECURITY.md](SECURITY.md). En résumé :

- En-têtes HTTP de sécurité configurés dans `next.config.ts` (`poweredByHeader: false`, HSTS en production).
- Cookies de session `httpOnly`, `SameSite=Lax`, `Secure` en HTTPS.
- CSP sans nonce, compatible avec les pages préparées au build : `src/lib/security/csp.ts`. Les formulaires du navigateur prennent leurs constantes dans `src/lib/validation/constants.ts` : Zod reste sur le serveur, car il essaie `eval` au chargement.
- Validation Zod de toutes les entrées ; échappement React par défaut.
- Aucun secret dans le code client ; `.env*` ignoré sauf `.env.example`.
- RLS sur toutes les tables ; journalisation des actions sensibles en Phase 7.

---

## 10. Déploiement

Voir [DEPLOYMENT.md](DEPLOYMENT.md). Cible : GitHub (code) → Vercel (application Next.js) + Supabase hébergé (données et authentification) + n8n auto-hébergé, avec environnements local, preview et production.

---

## 11. Décisions d'architecture (résumé)

| Décision                   | Choix                                                                                                                     | Justification                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Routage i18n               | `app/[locale]` + `src/proxy.ts`                                                                                           | URL indexables, sans dépendance i18n lourde, extensible            |
| Slugs localisés            | Tables `authRoutes` / `contentRoutes` + redirection du slug de mauvaise langue (proxy pour le contenu, requête conservée) | URL naturelles dans chaque langue, pas de duplication de logique   |
| Dictionnaires              | JSON importés côté serveur                                                                                                | Aucun poids JS côté client, typage par `satisfies`                 |
| Validation d'environnement | Zod, chargement paresseux                                                                                                 | Le build passe sans clés ; erreurs explicites à l'usage            |
| Séparation des secrets     | `env.ts` (public) / `env.server.ts` (`server-only`)                                                                       | Empêche toute fuite de secret vers le client                       |
| Session                    | `@supabase/ssr` serveur + cookies durcis, `getClaims()` dans le DAL                                                       | Session vérifiée côté serveur, cookies inaccessibles au JavaScript |
| Garde d'accès              | Proxy optimiste + `requireUser()` dans chaque page/action                                                                 | Défense en profondeur, pas de confiance au seul middleware         |
| Rôle utilisateur           | Table `user_roles` + fonctions `security definer`                                                                         | Non modifiable via les métadonnées utilisateur                     |
| Validation humaine         | Contraintes `CHECK` en base + garde applicative en Phase 7                                                                | Publication impossible sans validateur, même par erreur de code    |
| Cache                      | Cache Components + `use cache`                                                                                            | Modèle Next.js 16.5, invalidations ciblées par tags                |
| Accès externe              | API `/api/v1` + webhooks HMAC (anti-SSRF, corps bornés)                                                                   | Prépare n8n et une future application mobile                       |
| IA                         | OpenAI ou Ollama local côté serveur, JSON Schema + Zod                                                                    | Sorties contrôlées, coûts maîtrisés, zéro publication automatique  |
| Automatisation             | n8n → webhooks signés HMAC, déduplication `url_hash`, `automation_logs`                                                   | Idempotence, reprise sur échec, aucun secret dans les workflows    |
| Design system              | Jetons CSS Tailwind v4 + primitives maison                                                                                | Contraste AA, cohérence visuelle, aucune bibliothèque UI lourde    |
| Identité de marque         | Symbole SVG + assets PNG/ICO générés localement                                                                           | Aucun appel externe, favicon/OG/icônes maîtrisés                   |
