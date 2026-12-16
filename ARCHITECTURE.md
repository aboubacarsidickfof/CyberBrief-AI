# Architecture — CyberBrief AI

Ce document décrit l'architecture cible et ce qui est réellement implémenté. Les éléments marqués **(planifié, Phase N)** ne sont pas encore développés.

---

## 1. Vue d'ensemble

```text
                       ┌──────────────────────────────────────────────────┐
 Navigateur (PWA) ────▶│  Next.js 16.5 — App Router (Vercel)              │
 Futur mobile Expo ───▶│  • Pages /[locale]/... (Server Components)       │
                       │  • Server Actions (mutations internes)           │
                       │  • Route Handlers /api/v1/* (JSON versionné)     │
                       │  • src/proxy.ts (i18n, puis session Supabase)    │
                       └───────┬──────────────────┬───────────────┬───────┘
                               │                  │               │
                    @supabase/ssr (serveur)   OpenAI API      Stripe (Phase 9)
                               │           (serveur seul)          │
                               ▼                  │               │
                ┌──────────────────────────────────┴──┐            │
                │  SUPABASE                              │◀────────┘
                │  Auth · PostgreSQL + RLS · Storage     │
                └──────────────▲─────────────────────────┘
                               │ webhook signé HMAC + clé secrète (serveur)
                ┌──────────────┴─────────────────────────┐
                │  n8n (Docker local puis VPS)           │
                │  Gmail (label CYBER-NEWS) · RSS · NVD  │
                └────────────────────────────────────────┘
```

---

## 2. Principes d'architecture

1. **Le serveur décide** : les restrictions Premium, les rôles et la publication sont contrôlés côté serveur (RLS + gardes applicatives), jamais uniquement dans l'interface.
2. **Séparation client / serveur** : les secrets vivent dans des modules `server-only`. Seules les variables `NEXT_PUBLIC_*` atteignent le navigateur.
3. **Données externes non fiables** : emails, flux RSS et pages web sont traités comme des données, jamais comme des instructions (défense contre l'injection de prompt).
4. **L'IA propose, l'humain dispose** : aucun contenu généré n'est publié sans validation dans l'administration.
5. **Conventions Next.js 16.5** : `cacheComponents: true` + `partialPrefetching: true`, `proxy.ts` (ex-middleware), `generateStaticParams` obligatoire pour les segments racine dynamiques, `notFound()` pour les locales inconnues, `connection()` pour les Route Handlers dynamiques.
6. **API d'abord pour les intégrations** : n8n et les futurs clients mobiles passent par `/api/v1/*`, découplés de l'interface.

---

## 3. Structure applicative

| Chemin                                                 | Rôle                                                                                                                 | Statut                   |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| `src/app/[locale]/layout.tsx`                          | Layout racine : `<html lang>`, polices Geist, métadonnées, lien d'évitement                                          | Implémenté               |
| `src/app/[locale]/page.tsx`                            | Page d'accueil complète (design system, sections réelles, états vides honnêtes)                                      | Implémenté (Phase 2)     |
| `src/app/globals.css` + assets de marque               | Design system (jetons, utilitaires, animations) ; `favicon.ico`, `icon.png`, `apple-icon.png`, `public/og-image.png` | Implémenté (Phase 2)     |
| `src/app/[locale]/not-found.tsx`                       | 404 localisée (via `next/root-params`) pour les appels `notFound()` dans les pages                                   | Implémenté               |
| `src/app/global-not-found.tsx`                         | 404 globale bilingue (document HTML complet) pour les URL sans route ; activée par `experimental.globalNotFound`     | Implémenté               |
| `src/app/api/v1/health/route.ts`                       | Sonde de disponibilité                                                                                               | Implémenté               |
| `src/proxy.ts`                                         | Négociation de langue et redirection                                                                                 | Implémenté               |
| `src/lib/env.ts` / `env.server.ts`                     | Validation Zod des variables d'environnement                                                                         | Implémenté               |
| `src/lib/i18n/*` + `src/messages/*.json`               | Configuration et dictionnaires d'interface                                                                           | Implémenté               |
| `src/components/brand`, `ui`, `layout`, `home`, `i18n` | Logo, primitives UI, en-tête/pied de page, sections d'accueil, sélecteur de langue                                   | Implémenté (Phase 2)     |
| `src/lib/supabase/*`                                   | Clients Supabase navigateur / serveur / admin                                                                        | Planifié, Phase 3        |
| `src/server/queries`, `src/server/actions`             | Accès données et mutations                                                                                           | Planifié, Phases 3–8     |
| `src/app/[locale]/(public)/*`                          | Actualités, catégories, vulnérabilités, recherche                                                                    | Planifié, Phase 4        |
| `src/app/[locale]/(auth)/*`                            | Connexion, inscription, mot de passe                                                                                 | Planifié, Phase 3        |
| `src/app/[locale]/(app)/dashboard/*`                   | Espace utilisateur                                                                                                   | Planifié, Phase 8        |
| `src/app/[locale]/admin/*`                             | Administration                                                                                                       | Planifié, Phase 7        |
| `src/lib/ai/*`                                         | Prompts, schémas, coûts, garde-fous                                                                                  | Planifié, Phase 5        |
| `src/lib/security/*`                                   | Rate-limit, HMAC, validation d'URL                                                                                   | Planifié, Phases 6 et 11 |
| `automation/n8n/*`                                     | Workflows exportés                                                                                                   | Planifié, Phase 6        |

### Groupes de routes prévus

```text
src/app/[locale]/
├─ (public)/            # accueil, actualites, categories, vulnerabilites, recherche, article/[slug]
├─ (auth)/              # connexion, inscription, mot-de-passe-oublie, reinitialisation
├─ (app)/dashboard/     # vue d'ensemble, sauvegardes, preferences, alertes, historique, abonnement
└─ admin/               # articles, validation IA, categories, sources, utilisateurs, abonnements,
                        # traductions, journaux, automatisations, erreurs IA
```

---

## 4. Rendu et cache (Next.js 16.5)

- `cacheComponents: true` et `partialPrefetching: true` sont activés dans `next.config.ts`.
- Les données sont dynamiques par défaut ; on choisit explicitement ce qui est mis en cache avec `use cache` + `cacheLife` / `cacheTag`.
- `export const dynamic`, `revalidate`, `dynamicParams` et `runtime` **ne sont pas disponibles** avec Cache Components : ne pas les réintroduire.
- Les pages publiques (articles, listes) utiliseront `use cache` avec des tags (`articles`, `article:<id>`) invalidés après publication par `revalidateTag`.
- Les pages personnalisées (dashboard, admin) liront `cookies()` dans des composants enveloppés de `<Suspense>` ou resteront dynamiques.
- Les Route Handlers `GET` sont dynamiques par défaut ; `await connection()` garantit un rendu à la requête (utilisé par `/api/v1/health`).
- `generateStaticParams` doit retourner au moins une valeur pour chaque paramètre racine (`locales` pour `[locale]`).
- Les paramètres racine sont accessibles partout côté serveur via `next/root-params`.

### Routage multilingue

- Segment racine `[locale]`, locale par défaut `fr`, locales actives `fr` et `en`.
- `src/proxy.ts` redirige `/` et tout chemin non préfixé vers `/{locale}/...` :
  1. cookie `NEXT_LOCALE` (choix explicite) ;
  2. en-tête `Accept-Language` (fonction pure `negotiateLocale`) ;
  3. `fr` par défaut.
- Le proxy exclut `/api/*`, `/_next/static/*`, `/_next/image/*` et les fichiers statiques.
- **Ajouter une langue** : compléter `locales` et les libellés dans `src/lib/i18n/config.ts`, ajouter `src/messages/<code>.json`, l'enregistrer dans `dictionaries.ts`, puis ajouter les traductions en base (`article_translations`).
- **Contenu éditorial** : la table `articles` conserve le contenu original (`original_locale`) ; `article_translations` porte une traduction par langue, gérée indépendamment. Les identifiants CVE, noms propres et termes techniques ne sont jamais traduits.

---

## 5. Design system et interface (Phase 2)

### Jetons et styles (`src/app/globals.css`)

- Palette sombre : `--background #04070f`, `--surface #0a1122`, `--surface-elevated #0f1830`, `--line #1b2744`, `--foreground #f1f5ff`, `--muted #93a4c8`.
- Accent : `--accent #2f6bff` (décorations, halos, dégradés), `--accent-deep #2459e6` (fonds portant du texte blanc, contraste AA), `--accent-strong #7ba0ff` (textes accentués, survols).
- Polices Geist / Geist Mono chargées par `next/font/google` dans le layout racine.
- Utilitaires : `.bg-grid`, `.bg-grid-fade` (grilles techniques masquées), `.animate-rise`, `.animate-glow` (activées uniquement si `prefers-reduced-motion: no-preference`), `scroll-padding-top` pour les ancres sous l'en-tête collant.
- `cn()` dans `src/lib/utils.ts` combine `clsx` et `tailwind-merge`.

### Composants

| Chemin                                  | Rôle                                                                                                                               |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `src/components/brand/logo-mark.tsx`    | Symbole SVG de marque (même géométrie que l'icône et le favicon)                                                                   |
| `src/components/brand/wordmark.tsx`     | Logo cliquable (symbole + nom + pastille AI) ; nom accessible issu du texte visible                                                |
| `src/components/ui/button.tsx`          | `buttonVariants()` : variantes `primary`, `secondary`, `ghost` et tailles `sm`, `md`, `lg`                                         |
| `src/components/ui/badge.tsx`           | Pastille monospace (tons `accent`, `neutral`)                                                                                      |
| `src/components/ui/section-heading.tsx` | Sur-titre, titre `h2` et description de section                                                                                    |
| `src/components/layout/site-header.tsx` | En-tête collant (client) : navigation, sélecteur de langue, menu mobile (Échap, clic sur lien, verrouillage du défilement)         |
| `src/components/layout/site-footer.tsx` | Pied de page : marque, liens d'exploration localisés, sélecteur de langue, mentions                                                |
| `src/components/home/*`                 | Sections d'accueil : `Hero`, `PipelinePanel`, `TrustStrip`, `PlatformSection`, `NewsSection`, `CategoriesSection`, `MethodSection` |

### Assets de marque

- `src/app/favicon.ico` (16/32/48/256 px), `src/app/icon.png` (256 px), `src/app/apple-icon.png` (180 px), `public/og-image.png` (1200×630).
- `src/app/[locale]/layout.tsx` exporte `viewport` (`themeColor: #04070f`, `colorScheme: dark`) et déclare l'image Open Graph dans les métadonnées.

### Règles de contenu de la page d'accueil

- La page d'accueil décrit le produit et son pipeline réel (collecte, déduplication, analyse IA, revue humaine) sans métrique ni témoignage inventé.
- `NewsSection` n'affiche aucun article tant qu'aucune donnée réelle n'existe : état vide explicite (« Publications à venir ») et aucune donnée de démonstration.
- Les douze catégories sont affichées à titre informatif ; elles ne sont pas encore cliquables faute de pages dédiées (Phase 4).
- Les liens de navigation pointent vers les ancres de l'accueil localisé (`/fr#...`, `/en#...`), donc valides depuis la 404 ou toute future page.
- Aux phases suivantes, la page d'accueil sera branchée sur les vraies requêtes (`use cache` + tags) et les états vides remplacés uniquement par des données validées.

---

## 6. Accès aux données (planifié, Phase 3)

- `src/lib/supabase/client.ts` : client navigateur (`createBrowserClient`, clé publishable).
- `src/lib/supabase/server.ts` : client serveur lié à la session (`createServerClient` + cookies), utilisé par les Server Components et Actions.
- `src/lib/supabase/admin.ts` : client à clé secrète (`server-only`), réservé aux webhooks et tâches d'administration après vérification d'autorisation.
- Toutes les tables ont la **RLS activée**. Les rôles sont stockés dans `user_roles` (jamais dans les métadonnées modifiables par l'utilisateur).
- Les Server Actions et Route Handlers revérifient toujours l'authentification et le rôle côté serveur, indépendamment du proxy.
- Voir [DATABASE.md](DATABASE.md) pour le schéma complet.

---

## 7. Couche IA (planifié, Phase 5)

```text
Contenu source (extrait + URL + métadonnées)
        │
        ▼
[ Délimitation comme DONNÉES non fiables ]
        │
        ▼
OpenAI API (côté serveur uniquement, modèle économique, max_output_tokens)
        │
        ▼
JSON Schema strict ──▶ validation Zod ──▶ échec = retry borné puis statut `failed`
        │
        ▼
ai_analyses (contenu structuré, prompt_version, modèle, tokens, coût estimé)
        │
        ▼
articles.status = pending_review  ──▶ notification admin ──▶ validation humaine ──▶ published
```

- Trois niveaux : `quick_summary`, `technical_analysis`, `deep_analysis`.
- Sortie structurée : sujet, catégorie, titre, résumé, glossaire, conséquences, publics concernés, **faits confirmés / hypothèses / inconnues**, recommandations défensives, références.
- Garde-fous : contenu externe délimité et déclaré non fiable ; aucune instruction du contenu n'est exécutée ; références et URL revalidées côté serveur ; aucun fait, chiffre ou CVE inventé (champ laissé `null` ou marqué non confirmé si la source ne l'étaye pas).
- Maîtrise des coûts : pas d'appel si doublon, cache par empreinte de contenu, plafond mensuel `OPENAI_MONTHLY_BUDGET_USD`, journalisation des tokens et du coût estimé par appel.
- Détection de doublons : hash d'URL canonique, identifiant externe (GUID), empreinte de contenu, similarité de titre (Phase 5/6).

---

## 8. Automatisation (planifié, Phase 6)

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

- Journalisation de chaque exécution dans `automation_logs` (étapes, statut, tentatives, erreur).
- Idempotence : clé d'ingestion unique par source (hash d'URL canonique) ; rejeu sans doublon.
- Reprise : n8n réessaie avec backoff ; les éléments en échec restent traçables et rejouables.
- Droit d'auteur : seul un extrait court et le lien vers la source sont conservés ; jamais de republication intégrale.

---

## 9. Sécurité

Voir [SECURITY.md](SECURITY.md). En résumé :

- En-têtes HTTP de sécurité configurés dans `next.config.ts` (`poweredByHeader: false`, HSTS en production).
- CSP à nonce par requête : planifiée Phase 11 (générée dans `src/proxy.ts`).
- Validation Zod de toutes les entrées externes ; échappement React par défaut.
- Aucun secret dans le code client ; `.env*` ignoré sauf `.env.example`.
- RLS sur toutes les tables ; journalisation des actions sensibles.

---

## 10. Déploiement

Voir [DEPLOYMENT.md](DEPLOYMENT.md). Cible : GitHub (code) → Vercel (application Next.js) + Supabase (données) + n8n auto-hébergé, avec environnements local, preview et production.

---

## 11. Décisions d'architecture (résumé)

| Décision                   | Choix                                               | Justification                                                     |
| -------------------------- | --------------------------------------------------- | ----------------------------------------------------------------- |
| Routage i18n               | `app/[locale]` + `src/proxy.ts`                     | URL indexables, sans dépendance i18n lourde, extensible           |
| Dictionnaires              | JSON importés côté serveur                          | Aucun poids JS côté client, typage par `satisfies`                |
| Validation d'environnement | Zod, chargement paresseux                           | Le build passe sans clés ; erreurs explicites à l'usage           |
| Séparation des secrets     | `env.ts` (public) / `env.server.ts` (`server-only`) | Empêche toute fuite de secret vers le client                      |
| Cache                      | Cache Components + `use cache`                      | Modèle Next.js 16.5, invalidations ciblées par tags               |
| Accès externe              | API `/api/v1` + webhooks HMAC                       | Prépare n8n et une future application mobile                      |
| IA                         | OpenAI côté serveur, JSON Schema + Zod              | Sorties contrôlées, coûts maîtrisés, zéro publication automatique |
| Design system              | Jetons CSS Tailwind v4 + primitives maison          | Contraste AA, cohérence visuelle, aucune bibliothèque UI lourde   |
| Identité de marque         | Symbole SVG + assets PNG/ICO générés localement     | Aucun appel externe, favicon/OG/icônes maîtrisés                  |
