# CyberBrief AI

**Cyber Intelligence. Simplified.**

Plateforme internationale de veille et d'information en cybersécurité : actualités, vulnérabilités et analyses structurées, vérifiables et validées par un humain.

> **Statut : Phase 1 terminée (socle technique).** La Phase 2 (identité visuelle et interface) n'est pas encore commencée. Aucune donnée fictive n'est publiée et aucun déploiement en production n'a été effectué à ce stade.

---

## Sommaire

- [Stack technique](#stack-technique)
- [Démarrage rapide](#démarrage-rapide)
- [Scripts npm](#scripts-npm)
- [Variables d'environnement](#variables-denvironnement)
- [Structure du projet](#structure-du-projet)
- [Routes disponibles (Phase 1)](#routes-disponibles-phase-1)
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
| Runtime                          | Node.js ≥ 20.9 (testé avec Node 26.15.0)            | —                 |

Dépendances prévues pour les phases suivantes (non installées tant qu'elles ne sont pas utilisées) : `openai` (Phase 5), `recharts` / `lucide-react` (Phase 7), `stripe` (Phase 9), `serwist` (Phase 10), `vitest` (Phase 11).

---

## Démarrage rapide

Prérequis : Node.js ≥ 20.9, npm, Git.

```bash
# 1. Installer les dépendances
npm install

# 2. Créer la configuration locale (aucune clé n'est requise en Phase 1)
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

- **Phase 1** : seule `NEXT_PUBLIC_APP_URL` est utilisée (valeur par défaut : `http://localhost:3000`). Le projet démarre sans fichier `.env.local`.
- **Phases 3, 5, 6, 9** : les clés Supabase, OpenAI, n8n et Stripe deviennent nécessaires au fur et à mesure. Elles sont validées par [Zod](src/lib/env.ts) et [src/lib/env.server.ts](src/lib/env.server.ts) (protégé par `server-only`).
- Ne jamais préfixer une clé secrète par `NEXT_PUBLIC_` et ne jamais committer `.env.local`.

---

## Structure du projet

```text
cyberbrief-ai/
├─ src/
│  ├─ app/
│  │  ├─ [locale]/              # Layout racine, accueil, 404 localisée (FR/EN)
│  │  ├─ api/v1/health/         # Sonde de disponibilité
│  │  ├─ global-not-found.tsx   # 404 globale bilingue (URL sans route)
│  │  ├─ globals.css            # Tailwind + jetons de marque
│  │  └─ favicon.ico
│  ├─ components/
│  │  ├─ brand/                 # Logo typographique
│  │  └─ i18n/                  # Sélecteur de langue
│  ├─ lib/
│  │  ├─ i18n/                  # Locales, négociation, dictionnaires
│  │  ├─ ai/                    # (Phase 5) couche IA
│  │  ├─ security/              # (Phase 6/11) rate-limit, HMAC, URL guard
│  │  ├─ supabase/              # (Phase 3) clients Supabase
│  │  ├─ validation/            # (Phase 3+) schémas Zod partagés
│  │  ├─ env.ts                 # Variables publiques validées
│  │  ├─ env.server.ts          # Secrets serveur validés (server-only)
│  │  └─ site.ts                # Nom, slogan, version, URL absolue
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

## Routes disponibles (Phase 1)

| Route                          | Méthode | Comportement                                                                       |
| ------------------------------ | ------- | ---------------------------------------------------------------------------------- |
| `/`                            | GET     | Redirection 307 vers `/{locale}` : cookie `NEXT_LOCALE` > `Accept-Language` > `fr` |
| `/fr`, `/en`                   | GET     | Page de fondation localisée (pré-rendue statiquement)                              |
| `/fr/...`, `/en/...` (inconnu) | GET     | 404 rendue côté serveur (page bilingue, statut HTTP 404)                           |
| `/api/v1/health`               | GET     | `{"status":"ok","service":"CyberBrief AI","version":"0.1.0","timestamp":"..."}`    |

En-têtes de sécurité appliqués à toutes les réponses : `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `X-DNS-Prefetch-Control`, et `Strict-Transport-Security` en production. L'en-tête `X-Powered-By` est désactivé.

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
| 2     | Identité visuelle et interface      | En attente de validation |
| 3     | Base de données et authentification | Planifiée                |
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
