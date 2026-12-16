# CyberBrief AI

**Cyber Intelligence. Simplified.**

Plateforme internationale de veille et d'information en cybersécurité : actualités, vulnérabilités et analyses structurées, vérifiables et validées par un humain.

> **Statut : Phase 2 terminée (identité visuelle et interface), en attente de validation.** La Phase 3 (base de données et authentification) n'est pas encore commencée. Aucune donnée fictive n'est publiée et aucun déploiement en production n'a été effectué à ce stade.

---

## Sommaire

- [Stack technique](#stack-technique)
- [Démarrage rapide](#démarrage-rapide)
- [Scripts npm](#scripts-npm)
- [Variables d'environnement](#variables-denvironnement)
- [Structure du projet](#structure-du-projet)
- [Routes disponibles (Phases 1–2)](#routes-disponibles-phases-12)
- [Identité visuelle et design system (Phase 2)](#identité-visuelle-et-design-system-phase-2)
- [Documentation](#documentation)
- [Feuille de route](#feuille-de-route)
- [Règles du projet](#règles-du-projet)

---

## Stack technique

| Domaine                          | Technologie                                         | Version installée |
| -------------------------------- | --------------------------------------------------- | ----------------- |
| Framework                        | Next.js (App Router, Turbopack, Cache Components)   | 16.5.2            |
| UI                               | React / React DOM                                   | 19.3.1            |
| Langage                          | TypeScript (mode strict)                            | 5.9.3             |
| Styles                           | Tailwind CSS (`@tailwindcss/turbopack`)             | 4.3.3             |
| Validation                       | Zod                                                 | 4.6.7             |
| Base de données / Auth / Storage | Supabase (`@supabase/supabase-js`, `@supabase/ssr`) | 2.120.1 / 0.12.7  |
| Qualité                          | ESLint 10, Prettier 3.10 + plugin Tailwind          | —                 |
| Icônes                           | lucide-react                                        | 1.93.0            |
| Classes CSS                      | clsx, tailwind-merge                                | 2.1.1 / 3.7.3     |
| Runtime                          | Node.js ≥ 20.9 (testé avec Node 26.15.0)            | —                 |

Dépendances prévues pour les phases suivantes (non installées tant qu'elles ne sont pas utilisées) : `openai` (Phase 5), `recharts` (Phase 7), `stripe` (Phase 9), `serwist` (Phase 10), `vitest` (Phase 11).

---

## Démarrage rapide

Prérequis : Node.js ≥ 20.9, npm, Git.

```bash
# 1. Installer les dépendances
npm install

# 2. Créer la configuration locale (aucune clé n'est requise en Phase 2)
copy .env.example .env.local      # Windows
# cp .env.example .env.local      # macOS / Linux

# 3. Lancer le serveur de développement
npm run dev
```

Ouvrir [http://localhost:3000](http://localhost:3000) : le proxy redirige vers `/fr` ou `/en` selon la langue du navigateur.

```bash
# Vérification complète avant commit
npm run check        # lint + typecheck + build de production
```

---

## Scripts npm

| Script                 | Commande                       | Rôle                                               |
| ---------------------- | ------------------------------ | -------------------------------------------------- |
| `npm run dev`          | `next dev`                     | Serveur de développement                           |
| `npm run build`        | `next build`                   | Build de production                                |
| `npm start`            | `next start`                   | Serveur de production (après build)                |
| `npm run lint`         | `eslint .`                     | Analyse statique                                   |
| `npm run typecheck`    | `next typegen && tsc --noEmit` | Génère les types de routes puis vérifie TypeScript |
| `npm run format`       | `prettier --write .`           | Formate le code                                    |
| `npm run format:check` | `prettier --check .`           | Vérifie le formatage                               |
| `npm run check`        | lint + typecheck + build       | Contrôle complet                                   |

---

## Variables d'environnement

Toutes les variables sont documentées dans [`.env.example`](.env.example).

- **Phases 1–2** : seule `NEXT_PUBLIC_APP_URL` est utilisée (valeur par défaut : `http://localhost:3000`). Le projet démarre sans fichier `.env.local`.
- **Phases 3, 5, 6, 9** : les clés Supabase, OpenAI, n8n et Stripe deviennent nécessaires au fur et à mesure. Elles sont validées par [Zod](src/lib/env.ts) et [src/lib/env.server.ts](src/lib/env.server.ts) (protégé par `server-only`).
- Ne jamais préfixer une clé secrète par `NEXT_PUBLIC_` et ne jamais committer `.env.local`.

---

## Structure du projet

```text
cyberbrief-ai/
├─ public/
│  └─ og-image.png              # Image Open Graph 1200×630
├─ src/
│  ├─ app/
│  │  ├─ [locale]/              # Layout racine (header/footer), accueil, 404 localisée
│  │  ├─ api/v1/health/         # Sonde de disponibilité
│  │  ├─ global-not-found.tsx   # 404 globale bilingue (URL sans route)
│  │  ├─ globals.css            # Design system : jetons, utilitaires, animations
│  │  ├─ favicon.ico            # Favicon multi-tailles (16/32/48/256)
│  │  ├─ icon.png               # Icône d'application 256 px
│  │  └─ apple-icon.png         # Icône Apple Touch 180 px
│  ├─ components/
│  │  ├─ brand/                 # LogoMark (symbole) et Wordmark
│  │  ├─ home/                  # Sections de la page d'accueil
│  │  ├─ i18n/                  # Sélecteur de langue
│  │  ├─ layout/                # SiteHeader (menu mobile) et SiteFooter
│  │  └─ ui/                    # Button, Badge, SectionHeading
│  ├─ lib/
│  │  ├─ i18n/                  # Locales, négociation, dictionnaires
│  │  ├─ ai/                    # (Phase 5) couche IA
│  │  ├─ security/              # (Phase 6/11) rate-limit, HMAC, URL guard
│  │  ├─ supabase/              # (Phase 3) clients Supabase
│  │  ├─ validation/            # (Phase 3+) schémas Zod partagés
│  │  ├─ env.ts                 # Variables publiques validées
│  │  ├─ env.server.ts          # Secrets serveur validés (server-only)
│  │  ├─ site.ts                # Nom, slogan, version, URL absolue
│  │  └─ utils.ts               # cn() : clsx + tailwind-merge
│  ├─ messages/                 # fr.json, en.json (interface)
│  ├─ server/                   # (Phase 3+) queries et Server Actions
│  ├─ types/                    # (Phase 3+) types générés Supabase et métier
│  └─ proxy.ts                  # Résolution de langue (ex-middleware)
├─ supabase/migrations/         # (Phase 3) migrations SQL versionnées
├─ automation/n8n/              # (Phase 6) workflows exportés
├─ tests/                       # (Phase 11) tests automatisés
├─ .env.example
├─ next.config.ts               # Cache Components + en-têtes de sécurité
└─ AGENTS.md                    # Consignes Next.js générées (à conserver)
```

---

## Routes disponibles (Phases 1–2)

| Route                          | Méthode | Comportement                                                                                 |
| ------------------------------ | ------- | -------------------------------------------------------------------------------------------- |
| `/`                            | GET     | Redirection 307 vers `/{locale}` : cookie `NEXT_LOCALE` > `Accept-Language` > `fr`           |
| `/fr`, `/en`                   | GET     | Page d'accueil complète localisée (design system, sections réelles), pré-rendue statiquement |
| `/fr/...`, `/en/...` (inconnu) | GET     | 404 rendue côté serveur (page bilingue, statut HTTP 404)                                     |
| `/api/v1/health`               | GET     | `{"status":"ok","service":"CyberBrief AI","version":"0.2.0","timestamp":"..."}`              |

Assets de marque servis : `/favicon.ico` (16/32/48/256 px), `/icon.png` (256 px), `/apple-icon.png` (180 px), `/og-image.png` (1200×630).

En-têtes de sécurité appliqués à toutes les réponses : `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `X-DNS-Prefetch-Control`, et `Strict-Transport-Security` en production. L'en-tête `X-Powered-By` est désactivé.

---

## Identité visuelle et design system (Phase 2)

- **Palette** : bleu nuit quasi noir (`#04070f`), surfaces `#0a1122` / `#0f1830`, lignes `#1b2744`, texte `#f1f5ff`, texte secondaire `#93a4c8`, accent électrique `#2f6bff`, accent clair `#7ba0ff`, et `#2459e6` pour les fonds portant du texte blanc (contraste AA).
- **Typographie** : Geist (interface) et Geist Mono (libellés techniques), chargées via `next/font/google`.
- **Composants** : `buttonVariants()` (`primary` / `secondary` / `ghost`), `Badge`, `SectionHeading`, `LogoMark`, `Wordmark`, `SiteHeader` avec menu mobile accessible, `SiteFooter`, sections d'accueil (`Hero`, `PipelinePanel`, `TrustStrip`, `PlatformSection`, `NewsSection`, `CategoriesSection`, `MethodSection`).
- **Mouvement** : animations d'apparition et défilement fluide activés uniquement si `prefers-reduced-motion` ne les désactive pas.
- **Accessibilité** : lien d'évitement, focus visibles, contrastes AA (Lighthouse accessibilité 100), `aria-*` sur le menu mobile, structure de titres hiérarchisée.
- **Contenu** : la page d'accueil ne décrit que des éléments réels du produit ; le centre de news affiche un état vide explicite (« Publications à venir ») tant qu'aucun article validé n'existe. Les douze catégories sont présentées à titre informatif (pas encore de pages dédiées).

---

## Documentation

| Document                           | Contenu                                                   |
| ---------------------------------- | --------------------------------------------------------- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Architecture applicative, rendu, i18n, IA, automatisation |
| [DATABASE.md](DATABASE.md)         | Schéma PostgreSQL cible, relations, index, politiques RLS |
| [SECURITY.md](SECURITY.md)         | Mesures en place et contrôles planifiés                   |
| [API.md](API.md)                   | Conventions et endpoints `/api/v1`                        |
| [DEPLOYMENT.md](DEPLOYMENT.md)     | Environnements, comptes externes, déploiement, dépannage  |
| [CHANGELOG.md](CHANGELOG.md)       | Journal des modifications                                 |

---

## Feuille de route

| Phase | Contenu                             | Statut                   |
| ----- | ----------------------------------- | ------------------------ |
| 1     | Architecture et initialisation      | **Terminée**             |
| 2     | Identité visuelle et interface      | **Terminée**             |
| 3     | Base de données et authentification | En attente de validation |
| 4     | Système d'actualités                | Planifiée                |
| 5     | Intelligence artificielle           | Planifiée                |
| 6     | Automatisation n8n                  | Planifiée                |
| 7     | Administration                      | Planifiée                |
| 8     | Comptes utilisateurs                | Planifiée                |
| 9     | Abonnements et paiements (Stripe)   | Planifiée                |
| 10    | PWA                                 | Planifiée                |
| 11    | Sécurité et tests                   | Planifiée                |
| 12    | Déploiement                         | Planifiée                |

---

## Règles du projet

1. **Aucune donnée fictive** : pas de fausses actualités, CVE, victimes ou métriques.
2. **Validation humaine obligatoire** avant toute publication d'un contenu généré par IA.
3. **RLS toujours activée** sur les tables Supabase, sans exception.
4. **Secrets uniquement côté serveur** ; jamais dans le code client.
5. **Budget maîtrisé** : plafond mensuel IA, pas de dépense payante sans validation.

---

© CyberBrief AI — Projet privé, tous droits réservés.
