# Changelog

Toutes les modifications notables de CyberBrief AI sont documentées dans ce fichier.

Le format suit [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et le projet respecte le [versionnage sémantique](https://semver.org/lang/fr/).

## [Non publié]

### À venir — Phase 2

- Identité visuelle complète, design system et interface.
- Page d'accueil définitive (sections alimentées uniquement par de vraies données).

## [0.1.0] — 2026-12-16 — Phase 1 : fondation technique

### Ajouté

- Initialisation du projet Next.js 16.5.2 (App Router, Turbopack, Cache Components, Partial Prefetching) avec React 19.3.1, TypeScript strict et Tailwind CSS 4.3.3.
- Routage multilingue `fr` / `en` :
  - segment racine `src/app/[locale]` avec layout racine, page d'accueil de fondation et 404 localisée pour les appels `notFound()` ;
  - 404 globale bilingue `src/app/global-not-found.tsx` (document HTML complet, `experimental.globalNotFound`) pour les URL sans route ;
  - `src/proxy.ts` : redirection de `/` et des chemins non préfixés selon cookie `NEXT_LOCALE` > `Accept-Language` > `fr` ;
  - configuration i18n (`src/lib/i18n/config.ts`), dictionnaires JSON (`src/messages/fr.json`, `en.json`), `getDictionary` protégé par `server-only`.
- Composants de base : logo typographique `Wordmark`, sélecteur de langue accessible `LanguageSwitcher`.
- Validation typée des variables d'environnement avec Zod : `src/lib/env.ts` (public) et `src/lib/env.server.ts` (`server-only`, secrets).
- En-têtes de sécurité HTTP dans `next.config.ts` (nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, COOP, HSTS en production, `X-Powered-By` désactivé).
- Endpoint `GET /api/v1/health` (dynamique, `Cache-Control: no-store`).
- Identité de base : jetons de marque dans `src/app/globals.css` (bleu nuit, noir profond, bleu électrique), polices Geist et Geist Mono.
- Documentation : `README.md`, `ARCHITECTURE.md`, `DATABASE.md`, `SECURITY.md`, `API.md`, `DEPLOYMENT.md`, `CHANGELOG.md`, `.env.example`.
- Outillage qualité : Prettier + plugin Tailwind, ESLint, scripts `typecheck`, `format`, `format:check`, `check`.
- Squelette de dossiers pour les phases suivantes (`src/lib/{ai,security,supabase,validation}`, `src/server/{queries,actions}`, `supabase/migrations`, `automation/n8n`, `tests`).

### Modifié

- Remplacement du README et des fichiers du gabarit `create-next-app` (page, layout racine, SVG de démonstration) par le socle CyberBrief AI.
- `.gitignore` : exception ajoutée pour versionner `.env.example` tout en ignorant les autres fichiers `.env*`.

### Vérifié

- `npm run lint` : aucune erreur.
- `npm run typecheck` : aucune erreur.
- `npm run build` : build réussi (routes `/fr` et `/en` pré-rendues, `/api/v1/health` dynamique, proxy actif).
- Serveur de production :
  - `GET /` → `307` vers `/fr` (défaut), `/en` (Accept-Language `en-US`), `/fr` (Accept-Language `fr-CA`), `/en` (cookie `NEXT_LOCALE=en` prioritaire) ;
  - `GET /fr` et `GET /en` → `200`, `lang` correct, titres localisés, liens `hreflang` présents ;
  - en-têtes de sécurité présents, `X-Powered-By` absent ;
  - `GET /fr/page-inexistante`, `/en/nope`, `/fr/de`, `/fr/a/b/c` → `404` avec HTML complet rendu côté serveur (page bilingue « Page introuvable / Page not found », CSS chargé) ;
  - `GET /de` → redirection vers `/fr/de` puis `404` ;
  - `GET /` et `/fr` en mode développement (`npm run dev`) → redirection et `200` conformes ;
  - `GET /api/v1/health` → `200` JSON avec `Cache-Control: no-store` ;
  - ressources CSS/JS `/_next/static/*` → `200`.
- `npm audit` : 0 vulnérabilité.

### Non réalisé à ce stade

- Aucun déploiement (GitHub, Vercel, Supabase, n8n) : prévu en Phase 12.
- Aucune connexion Supabase, authentification ou table créée : Phase 3.
- Aucune intégration IA, automatisation n8n, Stripe ou PWA : Phases 5, 6, 9, 10.
- Aucune donnée éditoriale publiée.
