# Changelog

Toutes les modifications notables de CyberBrief AI sont documentées dans ce fichier.

Le format suit [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et le projet respecte le [versionnage sémantique](https://semver.org/lang/fr/).

## [Non publié]

### À venir — Phase 3

- Base de données PostgreSQL (Supabase), migrations versionnées, politiques RLS et authentification.

## [0.2.0] — 2026-12-16 — Phase 2 : identité visuelle et interface

### Ajouté

- Identité de marque : symbole `LogoMark` (SVG), logo `Wordmark` avec pastille AI, favicon multi-tailles (`src/app/favicon.ico`), icône 256 px (`src/app/icon.png`), icône Apple 180 px (`src/app/apple-icon.png`) et image Open Graph 1200×630 (`public/og-image.png`).
- Design system (`src/app/globals.css`) : palette bleu nuit / bleu électrique complétée par `--accent-deep` pour les fonds portant du texte blanc (contraste AA), utilitaires de grille `.bg-grid` / `.bg-grid-fade`, animations `.animate-rise` / `.animate-glow` conditionnées à `prefers-reduced-motion`.
- Primitives UI : `buttonVariants()` (`primary`, `secondary`, `ghost`), `Badge`, `SectionHeading`, utilitaire `cn()` (`clsx` + `tailwind-merge`).
- Mise en page : `SiteHeader` collant avec navigation et menu mobile accessible (fermeture par Échap, clic sur un lien, verrouillage du défilement, fermeture au passage en bureau), `SiteFooter` commun ; intégration dans le layout racine.
- Page d'accueil complète et bilingue (`src/components/home/*`) : hero et aperçu du pipeline de publication, bandeau d'engagements, présentation de la plateforme (6 capacités), centre de news avec état vide honnête, grille des 12 catégories, méthode en 4 étapes et engagements.
- `viewport` exporté dans le layout (`themeColor: #04070f`, `colorScheme: dark`) pour la base PWA ; image Open Graph déclarée dans les métadonnées du layout et de la page d'accueil.
- Dépendances : `lucide-react` 1.93.0, `clsx` 2.1.1, `tailwind-merge` 3.7.3.
- Contenus FR/EN complets pour la navigation, l'accueil et le pied de page (`src/messages/fr.json`, `src/messages/en.json`).

### Modifié

- `src/app/[locale]/page.tsx` : page de fondation provisoire remplacée par la page d'accueil définitive.
- `src/app/[locale]/layout.tsx` : ajout du `SiteHeader` et du `SiteFooter`, des métadonnées Open Graph / Twitter avec image, du `viewport`.
- `src/app/[locale]/not-found.tsx` et `src/app/global-not-found.tsx` : habillage aligné sur le design system (symbole de marque, grille fondue, boutons).
- `LanguageSwitcher` : pastille active en `accent-deep` (contraste AA).
- `Wordmark` : symbole + pastille AI, nom accessible aligné sur le texte visible.
- `README.md`, `ARCHITECTURE.md`, version du paquet `0.2.0`.

### Vérifié

- `npm run check` : lint, typecheck et build réussis (9 routes ; `/fr` et `/en` pré-rendus, `/api/v1/health` dynamique, `/icon.png` et `/apple-icon.png` statiques).
- Lighthouse (serveur de production, `/fr`) : accessibilité 100, bonnes pratiques 100, SEO 100, aucune erreur console.
- Chromium : 1440, 1280, 1024, 768, 390 et 360 px — aucun débordement horizontal ; palette et titres vérifiés visuellement en bureau et mobile.
- Menu mobile émulé (390 px) : ouverture (`aria-expanded="true"`, défilement verrouillé), fermeture par Échap, clic sur « Catégories » fermant le menu et défilant jusqu'à la section.
- Navigation de bureau : clic sur « Méthode » → ancre `#methode` et défilement jusqu'à la section.
- Version anglaise `/en` vérifiée en bureau et mobile (attribut `lang="en"`, contenu traduit, aucun débordement).
- Serveur de production :
  - `GET /` sans en-tête → `307` vers `/fr` ; avec `Accept-Language: en-US` → `/en` ; avec cookie `NEXT_LOCALE=en` prioritaire → `/en` ; `GET /de` → `307` vers `/fr/de` ;
  - `GET /fr` et `GET /en` → `200`, `lang` correct, titres localisés, `canonical`, `hreflang` (`fr`, `en`, `x-default`), `og:image` et `twitter:image` présents ;
  - `theme-color`, `favicon.ico`, `icon.png` et `apple-touch-icon` déclarés dans le HTML ;
  - `GET /fr/page-inexistante` → `404` avec page localisée rendue côté serveur ;
  - `GET /api/v1/health` → `200`, `Cache-Control: no-store`, version `0.2.0` ;
  - `/og-image.png`, `/icon.png`, `/apple-icon.png`, `/favicon.ico` → `200` avec types et tailles attendus ;
  - en-têtes de sécurité présents, `X-Powered-By` absent.

### Non réalisé à ce stade

- Aucune connexion Supabase, authentification, table ou donnée réelle : Phase 3.
- Aucune page de contenu (actualités, catégories, vulnérabilités) : Phase 4. Les catégories de l'accueil sont informatives et aucun article fictif n'est affiché.
- Aucune intégration IA, n8n, Stripe, PWA (manifest / service worker) ni déploiement : Phases 5, 6, 9, 10, 12.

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
