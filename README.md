# CyberBrief AI

**Cyber Intelligence. Simplified.**

Plateforme internationale de veille et d'information en cybersécurité : actualités, vulnérabilités et analyses structurées, vérifiables et validées par un humain.

> **Statut : Phase 7 livrée (administration), en attente de validation ; Phase 8 livrée (comptes utilisateurs), en attente de validation.** Le centre de contenu FR/EN et l'API publique (Phase 4) reposent sur PostgreSQL et la RLS ; la couche IA (Phase 5) orchestre des analyses structurées validées et les enregistre en `pending_review`, sans jamais publier automatiquement. Le fournisseur est configurable : OpenAI (clé requise, payant) ou **Ollama local** (gratuit, sans clé, `AI_PROVIDER=ollama`). L'automatisation (Phase 6) expose des webhooks signés HMAC protégés contre le rejeu et la SSRF, une ingestion idempotente (`ingest_items.url_hash`) et un workflow n8n versionné (RSS → signature → ingestion). Les vérifications IA et automatisation sont réalisées avec des mocks (aucun appel réseau ni écriture en base). Aucune donnée fictive n'est publiée, aucun paiement n'a été engagé et aucun déploiement en production n'a été effectué à ce stade.

---

## Sommaire

- [Stack technique](#stack-technique)
- [Démarrage rapide](#démarrage-rapide)
- [Scripts npm](#scripts-npm)
- [Variables d'environnement](#variables-denvironnement)
- [Structure du projet](#structure-du-projet)
- [Routes disponibles (Phases 1–6)](#routes-disponibles-phases-16)
- [Administration (Phase 7)](#administration-phase-7)
- [Espace personnel (Phase 8)](#espace-personnel-phase-8)
- [Automatisation n8n (Phase 6)](#automatisation-n8n-phase-6)
- [Couche IA (Phase 5)](#couche-ia-phase-5)
- [Centre de contenu et API publique (Phase 4)](#centre-de-contenu-et-api-publique-phase-4)
- [Base de données et authentification (Phase 3)](#base-de-données-et-authentification-phase-3)
- [Identité visuelle et design system (Phase 2)](#identité-visuelle-et-design-system-phase-2)
- [Documentation](#documentation)
- [Feuille de route](#feuille-de-route)
- [Règles du projet](#règles-du-projet)

---

## Stack technique

| Domaine                 | Technologie                                       | Version installée |
| ----------------------- | ------------------------------------------------- | ----------------- |
| Framework               | Next.js (App Router, Turbopack, Cache Components) | 16.5.2            |
| UI                      | React / React DOM                                 | 19.3.1            |
| Langage                 | TypeScript (mode strict)                          | 5.9.3             |
| Styles                  | Tailwind CSS (`@tailwindcss/turbopack`)           | 4.3.3             |
| Validation              | Zod                                               | 4.6.7             |
| Base de données         | PostgreSQL ≥ 15 (`pg`, `kysely`)                  | — / 0.29.10       |
| Comptes                 | Better Auth                                       | 1.7.32            |
| IA (serveur uniquement) | OpenAI SDK (`openai`)                             | 7.79.0            |
| Qualité                 | ESLint 10, Prettier 3.10 + plugin Tailwind        | —                 |
| Icônes                  | lucide-react                                      | 1.93.0            |
| Classes CSS             | clsx, tailwind-merge                              | 2.1.1 / 3.7.3     |
| Runtime                 | Node.js ≥ 20.9 (testé avec Node 26.15.0)          | —                 |

Dépendances prévues pour les phases suivantes (non installées tant qu'elles ne sont pas utilisées) : `recharts` (Phase 7). `tsx` (dev) exécute les vérifications IA et automatisation (`npm run verify:ai`, `npm run verify:automation`).

---

## Démarrage rapide

Prérequis : Node.js ≥ 20.9, npm, Git, et un serveur PostgreSQL 15 ou plus.

```bash
# 1. Installer les dépendances
npm install

# 2. Créer la configuration locale
copy .env.example .env.local      # Windows
# cp .env.example .env.local      # macOS / Linux

# 3. Créer la base et le compte du site (demande le mot de passe de PostgreSQL)
npm run db:setup                  # ou : npm run db:setup -- --port 5433

# 4. Au besoin, renseigner dans .env.local :
#    (Phase 5) AI_PROVIDER=ollama ou OPENAI_API_KEY
#    (Phase 6) AUTOMATION_WEBHOOK_SECRET (secret partagé avec n8n)

# 5. (Phase 6) Créer une source active dans `sources` (exemple SQL dans
#    automation/n8n/README.md) puis importer le workflow n8n versionné

# 6. Lancer le serveur de développement
npm run dev
```

Ouvrir [http://localhost:3000](http://localhost:3000) : le proxy redirige vers `/fr` ou `/en` selon la langue du navigateur.

> Sans base, l'application démarre et le site vitrine s'affiche, mais les contenus et les comptes sont annoncés indisponibles. Aucune donnée de démonstration n'est injectée.

```bash
# Vérification complète avant commit
npm run check        # lint + typecheck + build de production
```

**E-mails de compte** : en développement, sans Resend, les liens de confirmation s'affichent dans le terminal. En ligne, Resend est nécessaire ([DEPLOYMENT.md](DEPLOYMENT.md) § 4.11).

---

## Scripts npm

| Script                      | Commande                            | Rôle                                                                                                                                          |
| --------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`               | `next dev`                          | Serveur de développement                                                                                                                      |
| `npm run build`             | `next build`                        | Build de production                                                                                                                           |
| `npm start`                 | `next start`                        | Serveur de production (après build)                                                                                                           |
| `npm run lint`              | `eslint .`                          | Analyse statique                                                                                                                              |
| `npm run typecheck`         | `next typegen && tsc --noEmit`      | Génère les types de routes puis vérifie TypeScript                                                                                            |
| `npm run format`            | `prettier --write .`                | Formate le code                                                                                                                               |
| `npm run format:check`      | `prettier --check .`                | Vérifie le formatage                                                                                                                          |
| `npm run check`             | lint + typecheck + build            | Contrôle complet                                                                                                                              |
| `npm run verify:ai`         | `tsx scripts/verify-ai.mts`         | Couche IA avec clients OpenAI/Ollama et dépôt simulés (146 contrôles) : aucun appel réseau réel, aucune écriture en base                      |
| `npm run verify:automation` | `tsx scripts/verify-automation.mts` | Webhooks HMAC, anti-SSRF, ingestion et journaux avec dépôts, `fetch` et `lookup` simulés (103 contrôles) : aucun réseau ni écriture           |
| `npm run verify:admin`      | `tsx scripts/verify-admin.mts`      | Administration : relecture, traductions, utilisateurs, catégories, sources et suivi (75 contrôles) : aucun réseau ni écriture                 |
| `npm run verify:account`    | `tsx scripts/verify-account.mts`    | Espace personnel : favoris, historique, catégories suivies, alertes et suppression du compte (50 contrôles) : aucun réseau ni écriture        |
| `npm run verify:billing`    | `tsx scripts/verify-billing.mts`    | Abonnements : accès, paiement, messages signés et suppression du compte (42 contrôles) : aucun réseau ni écriture                             |
| `npm run verify:emails`     | `tsx scripts/verify-emails.mts`     | E-mails d'alerte et newsletter : contenu, inscription, reprises, désinscription et workflow n8n (39 contrôles) : aucun réseau ni écriture     |
| `npm run verify:push`       | `tsx scripts/verify-push.mts`       | Notifications sur l'appareil : adresses autorisées, chiffrement, envoi et affichage (16 contrôles) : aucun réseau ni écriture                 |
| `npm run verify:security`   | `tsx scripts/verify-security.mts`   | Limitation des abus (limites, empreintes, rafales, panne du compteur), adresse des visiteurs et CSP (22 contrôles) : aucun réseau ni écriture |
| `npm run verify:postgres`   | `node scripts/verify-postgres.mjs`  | Migrations, droits et règles SQL sur un PostgreSQL local jetable (551 contrôles) ; demande `TEST_DATABASE_URL`                                |
| `npm run db:setup`          | `node scripts/setup-database.mjs`   | Installe ou met à jour la base PostgreSQL, locale ou en ligne avec `-- --online` (demande le mot de passe administrateur)                     |
| `npm run verify:connection` | `tsx scripts/verify-connection.mts` | Installation et connexion directe sur un PostgreSQL local jetable (31 contrôles)                                                              |
| `npm run verify:accounts`   | `tsx scripts/verify-accounts.mts`   | Comptes, sessions et mots de passe sur un PostgreSQL local jetable (39 contrôles)                                                             |
| `npm run verify:queries`    | `tsx scripts/verify-queries.mts`    | Lectures et écritures de toutes les pages, et pannes, sur un PostgreSQL local jetable (96 contrôles)                                          |
| `npm run verify:secrets`    | `node scripts/verify-secrets.mjs`   | Recherche de clés secrètes dans tout l'historique Git                                                                                         |
| `npm run verify:deployment` | `tsx scripts/verify-deployment.mts` | Garde-fou de configuration, plan du site et `robots.txt` (23 contrôles) : aucun réseau                                                        |
| `npm run verify:legal`      | `tsx scripts/verify-legal.mts`      | Pages légales : publication, textes et adresses (15 contrôles) : aucun réseau                                                                 |
| `npm run verify:pwa`        | `tsx scripts/verify-pwa.mts`        | Site installable : manifeste, icônes, page de secours et étapes d'installation (20 contrôles) : aucun réseau ni écriture                      |

> `npm run verify:ai` n'effectue **aucun appel réseau ni écriture en base** : il vérifie les prompts, schémas Zod, nettoyage défensif, empreintes, coûts, plafond mensuel, cache, doublons, retries et création d'articles en `pending_review` avec des mocks.

> `npm run verify:automation` n'effectue **aucun appel réseau ni écriture en base** : il vérifie la signature HMAC et l'anti-rejeu, la lecture bornée du corps, les schémas Zod d'ingestion et de journaux, la protection anti-SSRF (DNS, IP privées, redirections, timeout, taille), l'idempotence `url_hash`, la reprise sur échec, les résultats d'analyse et la journalisation avec des dépôts, `fetch` et `lookup` simulés.

---

## Variables d'environnement

Toutes les variables sont documentées dans [`.env.example`](.env.example).

- **Phases 1–2** : seule `NEXT_PUBLIC_APP_URL` est utilisée (valeur par défaut : `http://localhost:3000`).
- **Phase 3** : `DATABASE_URL` et `AUTH_SECRET` (serveur uniquement), écrites par `npm run db:setup`. Sans elles, contenus et comptes sont annoncés indisponibles.
- **Phase 5** : `AI_PROVIDER` (`openai` par défaut ou `ollama` local/gratuit), `OPENAI_API_KEY`, `OPENAI_MODEL` (défaut `gpt-5-mini`), `OPENAI_MONTHLY_BUDGET_USD`, `OPENAI_TIMEOUT_MS`, `OPENAI_MAX_OUTPUT_TOKENS`, `OPENAI_MAX_ATTEMPTS`, `OPENAI_INPUT_PRICE_PER_MTOK`, `OPENAI_OUTPUT_PRICE_PER_MTOK`, `OPENAI_BASE_URL` (optionnel) ; en mode Ollama : `OLLAMA_BASE_URL` (défaut `http://127.0.0.1:11434`) et `OLLAMA_MODEL` (défaut `qwen3:8b`). En mode `openai`, sans clé la couche IA renvoie `unavailable` et aucun appel n'est effectué. En mode `ollama`, aucun coût n'est enregistré (tarifs forcés à 0) et aucune clé n'est requise. Les tarifs OpenAI sont indicatifs et servent à l'estimation dans `ai_analyses`.
- **Phase 6** : `AUTOMATION_WEBHOOK_SECRET` (serveur uniquement, secret HMAC partagé avec n8n, généré avec `openssl rand -hex 32`). Sans lui, les webhooks `/api/v1/automation/*` répondent `503 service_unavailable`. Il n'est jamais préfixé `NEXT_PUBLIC_` ni versionné.
- **Phase 9** : `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` et `STRIPE_PRO_PRODUCT_ID` (serveur uniquement). Sans elles, le site annonce que l'abonnement n'est pas ouvert ([DEPLOYMENT.md](DEPLOYMENT.md) § 4.10). Toutes les variables serveur sont validées par [Zod](src/lib/env.ts) et [src/lib/env.server.ts](src/lib/env.server.ts) (protégé par `server-only`).
- **Phase 9 (e-mails)** : `RESEND_API_KEY` et `EMAIL_FROM` (serveur uniquement). Sans elles, le site annonce que les e-mails ne sont pas disponibles ([DEPLOYMENT.md](DEPLOYMENT.md) § 4.11). `NEWSLETTER_DAILY_LIMIT` (facultatif) limite les envois de la newsletter (§ 4.12).
- **Phase 10 (notifications)** : `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY`. Sans elles, le site annonce que les notifications sur l'appareil ne sont pas disponibles ([DEPLOYMENT.md](DEPLOYMENT.md) § 4.13).
- Ne jamais préfixer une clé secrète par `NEXT_PUBLIC_` et ne jamais committer `.env.local`.

---

## Structure du projet

```text
cyberbrief-ai/
├─ automation/
│  └─ n8n/
│     ├─ README.md              # Contrat des webhooks, prérequis Docker, exemple SQL de source
│     └─ cyberbrief-rss-to-ingest.json  # Workflow n8n RSS → signature HMAC → ingestion
├─ public/
│  └─ og-image.png              # Image Open Graph 1200×630
├─ scripts/
│  ├─ verify-ai.mts             # Vérification couche IA avec mocks (npm run verify:ai)
│  ├─ verify-automation.mts     # Vérification automatisation n8n avec mocks (npm run verify:automation)
│  └─ setup-database.mjs        # Installation et mise à jour de la base (npm run db:setup)
├─ src/
│  ├─ app/
│  │  ├─ [locale]/
│  │  │  ├─ layout.tsx          # Layout racine (header/footer, en-tête auth, polices)
│  │  │  ├─ page.tsx            # Accueil bilingue
│  │  │  ├─ not-found.tsx       # 404 localisée
│  │  │  ├─ actualites|news/     # Actualités et fiche article (FR / EN)
│  │  │  ├─ recherche|search/    # Recherche plein texte (FR / EN)
│  │  │  ├─ categories/          # Catégories et fiche catégorie
│  │  │  ├─ vulnerabilites|vulnerabilities/  # Vulnérabilités et fiche CVE (FR / EN)
│  │  │  ├─ connexion|login/     # Connexion (FR / EN)
│  │  │  ├─ inscription|signup/  # Inscription (FR / EN)
│  │  │  ├─ mot-de-passe-oublie|forgot-password/
│  │  │  ├─ reinitialiser-mot-de-passe|reset-password/
│  │  │  ├─ tableau-de-bord|dashboard/  # Espace personnel protégé
│  │  │  └─ auth/callback/route.ts      # Lien de confirmation reçu par e-mail
│  │  ├─ api/v1/                 # health, articles, categories, vulnerabilities, automation/ingest|logs
│  │  ├─ global-not-found.tsx    # 404 globale bilingue (URL sans route)
│  │  ├─ globals.css            # Design system : jetons, utilitaires, animations
│  │  ├─ favicon.ico            # Favicon multi-tailles (16/32/48/256)
│  │  ├─ icon.png               # Icône d'application 256 px
│  │  └─ apple-icon.png         # Icône Apple Touch 180 px
│  ├─ components/
│  │  ├─ auth/                  # Formulaires, champs, alertes, en-tête auth, déconnexion
│  │  ├─ brand/                 # LogoMark (symbole) et Wordmark
│  │  ├─ content/               # Vues et composants du centre de contenu (listes, fiches, filtres, pagination)
│  │  ├─ dashboard/             # Contenu protégé et squelette de chargement
│  │  ├─ home/                  # Sections de la page d'accueil
│  │  ├─ i18n/                  # Sélecteur de langue
│  │  ├─ layout/                # SiteHeader (menu mobile) et SiteFooter
│  │  └─ ui/                    # Button, Badge, SectionHeading
│  ├─ lib/
│  │  ├─ ai/                    # Prompts versionnés, schémas Zod, client OpenAI et adaptateur Ollama (server-only), nettoyage, empreintes, coûts
│  │  ├─ api/                   # Enveloppes JSON, erreurs, sérialiseurs publics, contrôle des webhooks (response.ts, serializers.ts, automation-webhook.ts)
│  │  ├─ auth/                  # paths.ts, actions.ts, dal.ts, metadata.ts
│  │  ├─ automation/            # HMAC, lecture bornée du corps, schémas d'ingestion et de journaux
│  │  ├─ content/               # Chemins localisés (paths.ts), formatage et structures (format.ts, structure.ts)
│  │  ├─ i18n/                  # Locales, négociation, dictionnaires
│  │  ├─ security/              # Vérification anti-SSRF des URL (URLVerification)
│  │  ├─ validation/            # auth.ts, content.ts (schémas Zod et filtres d'URL)
│  │  ├─ env.ts                 # Variables publiques validées
│  │  ├─ env.server.ts          # Secrets serveur validés (server-only)
│  │  ├─ seo.ts                 # Canonical, hreflang, Open Graph / Twitter
│  │  ├─ site.ts                # Nom, slogan, version, URL absolue
│  │  └─ utils.ts               # cn() : clsx + tailwind-merge
│  ├─ messages/                 # fr.json, en.json (interface)
│  ├─ server/
│  │  ├─ ai/                    # Orchestration testable (`analyze.ts`), dépôt PostgreSQL, câblage serveur
│  │  ├─ automation/            # Ingestion idempotente, journaux, dépôt PostgreSQL, câblage serveur
│  │  └─ queries/               # Requêtes RLS sur contenu publié (news, categories, vulnerabilities)
│  ├─ types/database.ts         # Types de la base (schéma public)
│  └─ proxy.ts                  # i18n, rafraîchissement de session, garde optimiste
├─ database/                    # Migrations SQL, appliquées par npm run db:setup
├─ tests/postgres/              # Droits et règles SQL (npm run verify:postgres)
├─ .env.example
├─ next.config.ts               # Cache Components + en-têtes de sécurité
└─ AGENTS.md                    # Consignes Next.js générées (à conserver)
```

---

## Routes disponibles (Phases 1–6)

| Route                                                              | Méthode   | Comportement                                                                                                                                                           |
| ------------------------------------------------------------------ | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                                                                | GET       | Redirection 307 vers `/{locale}` : cookie `NEXT_LOCALE` > `Accept-Language` > `fr`                                                                                     |
| `/fr`, `/en`                                                       | GET       | Page d'accueil localisée (design system, sections réelles), pré-rendue statiquement                                                                                    |
| `/fr/...`, `/en/...` (inconnu)                                     | GET       | 404 localisée rendue côté serveur                                                                                                                                      |
| `/fr/actualites`, `/en/news`                                       | GET       | Liste paginée et filtrable des articles publiés (`?category=`, `?criticality=`, `?from=`, `?to=`, `?sort=`, `?page=`), états vides honnêtes                            |
| `/fr/actualites/:slug`, `/en/news/:slug`                           | GET       | Fiche article localisée (traduction publiée ou repli sur l'original), analyse approfondie verrouillée pour les non-abonnés, `noindex` si absente                       |
| `/fr/recherche`, `/en/search`                                      | GET       | Recherche (`?q=`) dans les articles publiés et leurs traductions publiées, `noindex`                                                                                   |
| `/fr/categories`, `/en/categories`                                 | GET       | Catégories actives localisées ; `/fr/categories/:slug` liste les articles publiés de la catégorie                                                                      |
| `/fr/vulnerabilites`, `/en/vulnerabilities`                        | GET       | Liste paginée et filtrable des vulnérabilités enregistrées (`?severity=`, `?exploited=`, `?product=`, `?from=`, `?to=`, `?sort=`, `?page=`)                            |
| `/fr/vulnerabilites/:cveId`, `/en/vulnerabilities/:cveId`          | GET       | Fiche CVE (CVSS, produits, remédiation, correctifs, sources) ; format invalide ou CVE absente → 404 localisée                                                          |
| `/api/v1/health`                                                   | GET       | `{"status":"ok","service":"CyberBrief AI","version":"0.6.0","timestamp":"..."}`, `Cache-Control: no-store`                                                             |
| `/api/v1/articles`                                                 | GET       | Liste paginée d'articles publiés localisés (`locale`, `category`, `criticality`, `q`, `from`, `to`, `sort`, `page`, `limit`)                                           |
| `/api/v1/articles/:slug`                                           | GET       | Fiche article localisée (`?locale=`), analyse approfondie selon le rôle, `availableLocales`                                                                            |
| `/api/v1/categories`                                               | GET       | Catégories actives localisées (`?locale=`)                                                                                                                             |
| `/api/v1/vulnerabilities`                                          | GET       | Liste paginée de vulnérabilités enregistrées (`severity`, `exploited_in_wild`, `product`, `from`, `to`, `sort`, `page`, `limit`)                                       |
| `/api/v1/vulnerabilities/:cveId`                                   | GET       | Fiche CVE (identifiant insensible à la casse), `404 not_found` sinon                                                                                                   |
| `/api/v1/automation/ingest`                                        | POST      | Webhook n8n signé HMAC : validation Zod, anti-SSRF, déduplication `url_hash`, `ingest_items` + `analyzeSource()` (article en `pending_review`). `maxDuration = 60`     |
| `/api/v1/automation/logs`                                          | POST      | Webhook n8n signé HMAC : enregistre une étape/erreur dans `automation_logs` (`201`)                                                                                    |
| `/fr/connexion`, `/en/login`                                       | GET       | Connexion (noindex). Un utilisateur connecté est redirigé vers son tableau de bord ou le `suivant` validé. Notices `?etat=`                                            |
| `/fr/inscription`, `/en/signup`                                    | GET       | Inscription (noindex) : nom affiché facultatif, e-mail, mot de passe et confirmation                                                                                   |
| `/fr/mot-de-passe-oublie`, `/en/forgot-password`                   | GET       | Demande de réinitialisation (noindex), réponse générique anti-énumération                                                                                              |
| `/fr/reinitialiser-mot-de-passe`, `/en/reset-password`             | GET       | Formulaire de nouveau mot de passe (noindex) si session de récupération valide, sinon panneau « Lien invalide »                                                        |
| `/fr/tableau-de-bord`, `/en/dashboard`                             | GET       | Espace personnel protégé (noindex) : salutation, e-mail, rôle, ancienneté, déconnexion. Sans session → 307 vers la connexion                                           |
| `/fr/tableau-de-bord/favoris`, `/en/dashboard/bookmarks`           | GET       | Favoris du lecteur : `?page=` (session requise, noindex)                                                                                                               |
| `/fr/tableau-de-bord/historique`, `/en/dashboard/history`          | GET       | Historique de lecture : `?page=` (session requise, noindex)                                                                                                            |
| `/fr/tableau-de-bord/ma-veille`, `/en/dashboard/my-feed`           | GET       | Articles des catégories suivies : `?page=` (session requise, noindex)                                                                                                  |
| `/fr/tableau-de-bord/reglages`, `/en/dashboard/settings`           | GET       | Profil, langue, catégories suivies, suppression du compte (session requise, noindex)                                                                                   |
| `/fr/tarifs`, `/en/pricing`                                        | GET       | Offres Gratuit et Pro ; prix lus dans Stripe                                                                                                                           |
| `/api/v1/stripe/webhook`                                           | POST      | Messages signés de Stripe                                                                                                                                              |
| `/fr/desinscription`, `/en/unsubscribe`                            | GET       | Désinscription des e-mails, sans connexion                                                                                                                             |
| `/fr/confirmer-newsletter`, `/en/confirm-newsletter`               | GET       | Confirmation de l'inscription à la newsletter                                                                                                                          |
| `/manifest.webmanifest`, `/sw.js`                                  | GET       | Site installable et page de secours hors connexion                                                                                                                     |
| `/api/v1/email/unsubscribe`                                        | GET, POST | Désinscription en un clic depuis les messageries                                                                                                                       |
| `/api/v1/automation/alert-emails`                                  | POST      | Envoi des notifications sur les appareils, des e-mails d'alerte dus et de la newsletter (webhook n8n signé HMAC)                                                       |
| `/fr/tableau-de-bord/alertes`, `/en/dashboard/alerts`              | GET       | Alertes du lecteur (session requise, noindex)                                                                                                                          |
| `/fr/tableau-de-bord/notifications`, `/en/dashboard/notifications` | GET       | Articles repérés par les alertes : `?page=` (session requise, noindex)                                                                                                 |
| `/fr/auth/callback`, `/en/auth/callback`                           | GET       | Lien de confirmation reçu par e-mail (`token`). Redirection 307 `no-store` ; erreur → connexion `?etat=lien-invalide`                                                  |
| `/fr/admin`, `/en/admin`                                           | GET       | Relecture des articles (admin, noindex) : `?status=`, `?criticality=`, `?q=`, `?page=` ; articles à relire par défaut                                                  |
| `/{locale}/admin/articles/:id`                                     | GET       | Fiche de relecture : corriger, publier, rejeter, dépublier (admin, noindex)                                                                                            |
| `/{locale}/admin/articles/:id/translation`                         | GET       | Traduction anglaise : préparer par l'IA, corriger, publier, dépublier (admin, noindex)                                                                                 |
| `/{locale}/admin/categories`, `/new`, `/:id`                       | GET       | Catégories : textes FR/EN, ordre, activation (admin, noindex)                                                                                                          |
| `/{locale}/admin/users`, `/:id`                                    | GET       | Utilisateurs : `?q=`, `?role=`, `?page=` ; changement de rôle, abonnement en lecture seule (admin, noindex)                                                            |
| `/{locale}/admin/sources`, `/new`, `/:id`                          | GET       | Sources d'ingestion : liste, ajout, modification, désactivation (admin, noindex)                                                                                       |
| `/{locale}/admin/monitoring`                                       | GET       | Suivi : `?view=items\|analyses\|logs`, `?status=`, `?page=` (admin, noindex)                                                                                           |
| Slugs de mauvaise langue                                           | GET       | Redirection 307 vers le slug canonique de la langue courante en conservant la query string (`/fr/news` → `/fr/actualites`, `/en/tableau-de-bord` → `/en/dashboard`, …) |

Assets de marque servis : `/favicon.ico` (16/32/48/256 px), `/icon.png` (256 px), `/apple-icon.png` (180 px), `/og-image.png` (1200×630).

En-têtes de sécurité appliqués à toutes les réponses : `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `X-DNS-Prefetch-Control`, et `Strict-Transport-Security` en production. L'en-tête `X-Powered-By` est désactivé.

---

## Couche IA (Phase 5)

- **Client serveur uniquement** (`src/lib/ai/client.ts`, `server-only`) : deux fournisseurs sélectionnés par `AI_PROVIDER` :
  - `openai` : SDK `openai` en Responses API avec Structured Outputs (`zodTextFormat`), `store: false`, `maxRetries: 0` et timeout configurable. Sans `OPENAI_API_KEY`, aucun client n'est créé et `analyzeSource()` renvoie `unavailable` (`configuration`).
  - `ollama` (local, gratuit) : adaptateur `src/lib/ai/ollama.ts` vers `/api/chat` avec `format` JSON Schema dérivé du schéma Zod, `stream: false`, `num_predict`, timeout, `providerRequestId` nul et coût forcé à `0`. Exemple : `ollama pull qwen3:8b`, puis `AI_PROVIDER=ollama` et `OLLAMA_MODEL=qwen3:8b` dans `.env.local`. Sans modèle local démarré, l'analyse échoue proprement (`failed`, sans article) après `OPENAI_MAX_ATTEMPTS`.
- **Prompts versionnés** (`src/lib/ai/prompts.ts`, `PROMPT_VERSION = 2026-12-18.1`) : toutes les données externes (titre, résumé, contenu, métadonnées) sont encadrées par des balises à nonce imprévisible et déclarées **non fiables** ; le prompt système interdit explicitement d'exécuter les instructions du contenu. Le contenu est nettoyé de ses pseudo-balises et borné à 12 000 caractères.
- **Sorties structurées et validées** (`src/lib/ai/schemas.ts`, `src/lib/ai/sanitize.ts`) : trois schémas stricts (`quick_summary`, `technical_analysis`, `deep_analysis`) validés par Zod, quel que soit le fournisseur ; nouvelle tentative bornée (`OPENAI_MAX_ATTEMPTS`) avec note de correction, puis statut `failed` sans article. Les références sont limitées à l'URL source et aux URL `https://` réellement présentes dans la source ; les identifiants CVE ne sont conservés que s'ils y figurent ; les caractères de contrôle sont retirés.
- **Traçabilité et coûts** (`src/lib/ai/fingerprint.ts`, `src/lib/ai/pricing.ts`) : empreinte SHA-256 (URL normalisée sans paramètres de suivi + contenu + niveau + modèle + version de prompt) stockée dans `ai_analyses.content.fingerprint` ; cache complet si une analyse identique est déjà `completed` ; blocage si un article existe déjà pour la même URL source ; plafond mensuel `OPENAI_MONTHLY_BUDGET_USD` vérifié avant tout appel ; tokens, modèle, version de prompt et coût estimé enregistrés par appel. `OPENAI_INPUT_PRICE_PER_MTOK` / `OPENAI_OUTPUT_PRICE_PER_MTOK` fournissent des tarifs indicatifs (ignorés en mode `ollama`).
- **Écriture serveur et validation humaine** (`src/server/ai/analyze.ts`, `repository.ts`, `analyze-source.ts`) : le cœur `analyzeSource()` reçoit client et dépôt par injection (testable sans réseau) ; le dépôt PostgreSQL utilise `service_role` (`server-only`). Une analyse réussie crée une ligne `ai_analyses` (`completed`) et un article **`pending_review`** uniquement, avec `published_at`, `created_by`, `validated_by` et `validated_at` à `null` ; l'analyse approfondie marque l'article `is_premium = true`. Aucune publication automatique : le webhook d'ingestion signé (Phase 6) est le seul déclencheur et appelle `analyzeSource()`.
- **Vérification sans appel payant** : `npm run verify:ai` exécute **151/151 contrôles** avec des clients (OpenAI/Ollama via `fetch` simulé) et un dépôt simulés (prompts et injection, schémas, nettoyage CVE/URL, empreinte, coût, retries, échecs, plafond, cache, doublon, slug, statut `pending_review`, requête et réponse Ollama, erreurs HTTP/JSON). Détail dans [SECURITY.md](SECURITY.md) et [CHANGELOG.md](CHANGELOG.md).

---

## Administration (Phase 7)

- **Relecture** : `/{locale}/admin` liste les articles à relire ; la fiche affiche la source d'origine, les CVE citées et l'historique à côté du texte de l'IA, entièrement modifiable.
- **Décisions** : enregistrer, publier (confirmation), rejeter (motif obligatoire), dépublier. La publication enregistre le validateur et la date.
- **Sources** : `/{locale}/admin/sources` liste, ajoute, modifie et désactive les sources. L'identifiant est figé après création (n8n s'en sert) ; l'adresse du flux se règle aussi dans n8n.
- **Traductions anglaises** : « Préparer la traduction », depuis la fiche d'un article, fait rédiger un brouillon par l'IA (un appel par clic, compté dans le plafond). L'administrateur le corrige à côté du français, puis le publie. Si le français change ensuite, la traduction est signalée à revoir, sans être retirée du site.
- **Catégories** : `/{locale}/admin/categories` ajoute, renomme, ordonne et désactive. L'identifiant est figé ; l'IA ne classe que dans les 12 catégories d'origine.
- **Utilisateurs** : `/{locale}/admin/users` cherche par nom ou e-mail et change un rôle après confirmation. Personne ne modifie son propre rôle. L'abonnement est en lecture seule : seul le rôle ouvre l'accès.
- **Suivi** : `/{locale}/admin/monitoring` affiche le coût IA du mois face au plafond, les éléments reçus (échecs et blocages d'abord), les analyses en échec et les journaux n8n.
- **Protection** : rôle revérifié à chaque action, écriture sous RLS, trace dans `admin_logs` écrite avant la modification, conflit détecté si l'article a changé depuis son ouverture.
- **Langue** : les articles sont rédigés en français. Sans traduction publiée, le site anglais les signale comme version originale (français).
- **Premier administrateur** : voir [DEPLOYMENT.md](DEPLOYMENT.md) § 4.7.
- **Vérification** : `npm run verify:admin` (75 contrôles, mocks uniquement).

---

## Espace personnel (Phase 8)

- **Favoris** : « Enregistrer » sur la fiche d'un article. Un visiteur passe par la connexion, puis revient à l'article.
- **Historique** : un article y entre après 10 secondes d'affichage, onglet visible. Le lecteur peut retirer une ligne ou tout effacer.
- **Tableau de bord** : 3 derniers favoris et 3 dernières lectures, avec une page complète pour chaque liste.
- **Visibilité** : un article dépublié, ou Premium pour un compte gratuit, est masqué des listes sans en être supprimé.
- **Réglages** : nom affiché, langue et catégories suivies. La langue vaut pour les adresses sans `/fr` ni `/en`.
- **Ma veille** : derniers articles des catégories suivies, choisies dans les réglages ou avec « Suivre » sur une page de catégorie.
- **Suppression du compte** : immédiate et définitive, avec le mot de passe. Refusée à un administrateur et à un compte qui a validé un contenu.
- **Migrations** : `20261224170000_phase8_personal_data_privacy.sql` et `20261224180000_phase8_alerts.sql`.
- **Alertes** : par catégorie, mot-clé et criticité minimale ; 3 pour un compte gratuit, 20 pour Pro, Business et Admin (`ALERT_LIMITS` et la fonction `enforce_alert_limit` doivent rester égales).
- **Notifications** : créées à la publication d'un article, une seule fois par article. Une cloche dans l'en-tête indique le nombre de non lues.
- **Vérification** : `npm run verify:account` (42 contrôles, mocks uniquement).

---

## Automatisation n8n (Phase 6)

- **Webhooks signés** : `POST /api/v1/automation/ingest` et `POST /api/v1/automation/logs` exigent `X-CyberBrief-Timestamp` (Unix secondes) et `X-CyberBrief-Signature` = HMAC SHA-256 hexadécimal de `${timestamp}.${corps brut}` avec `AUTOMATION_WEBHOOK_SECRET` (préfixe `sha256=` accepté). Tolérance anti-rejeu de 5 minutes (±300 s), comparaison `timingSafeEqual`, vérification avant tout parsing JSON. Corps bruts lus en flux et bornés (128 Ko ingestion, 32 Ko journaux → `413 payload_too_large`). Signature ou horodatage invalide → `401 unauthorized` ; secret absent → `503 service_unavailable`.
- **Validation stricte** (`src/lib/automation/schemas.ts`) : schémas Zod fermés (champ inconnu refusé) ; URL source `https://` sans identifiants ; titre, extrait et contenu bornés ; date ISO avec fuseau ; kind énuméré ; CVE au format `CVE-AAAA-NNNN` ; niveau d'analyse fixé côté serveur (`technical_analysis` pour avis/vulnérabilités/rapports, `quick_summary` pour les actualités, `deep_analysis` uniquement explicite).
- **Anti-SSRF** (`src/lib/security/url-verification.ts`) : HTTPS port 443 uniquement, hôtes locaux/internes bloqués, résolution DNS puis refus des adresses privées/boucle locale/lien-local/métadonnées/multicast/réservées (IPv4, IPv6, IPv4 mappée, NAT64, 6to4, ULA…), redirections manuelles plafonnées à 3 et revalidées, timeout global 8 s, réponse bornée à 1 Mo (`HEAD` puis repli `GET`), `fetch`/`lookup` injectables.
- **Ingestion idempotente** (`src/server/automation/ingest.ts`) : source active obligatoire, normalisation d'URL + `url_hash` (`computeUrlHash`), déduplication sur `ingest_items.url_hash` (doublon déjà traité renvoyé sans réseau ni IA), reprise d'un élément `failed` ou resté en `processing` plus de 15 minutes (`attempts` incrémenté), création `ingest_items` en `processing`, appel `analyzeSource()` qui crée l'article **`pending_review`** uniquement, puis statut final `processed`/`duplicate`/`failed`. Un échec d'analyse (`failed`, `budget_exceeded`, `invalid_input`) ou une indisponibilité renvoie une réponse exploitable par n8n (rejeu possible).
- **Journalisation** (`src/server/automation/logs.ts`) : `automation_logs` (écriture `service_role` uniquement) avec `runId`, `workflowName`, `status` (`running`, `success`, `partial`, `failed`), étape, message, erreurs, durée et références optionnelles vérifiées (`sourceSlug`, `ingestItemId`, `articleId`) ; réponse `201`.
- **Dépôt et routes** (`src/server/automation/repository.ts`, `service.ts`, `src/app/api/v1/automation/*`) : dépôt PostgreSQL `service_role` (`server-only`), `await connection()`, `maxDuration = 60` sur l'ingestion, `Cache-Control: no-store`. Aucune migration supplémentaire : `sources`, `ingest_items` et `automation_logs` existent déjà.
- **Workflow n8n** : [`automation/n8n/cyberbrief-rss-to-ingest.json`](automation/n8n/cyberbrief-rss-to-ingest.json) (planification → flux RSS → normalisation + signature HMAC → `POST /api/v1/automation/ingest`, livré inactif et sans secret) et [`automation/n8n/README.md`](automation/n8n/README.md) (contrat des webhooks, prérequis Docker, exemple SQL pour créer une source active, variantes Gmail/NVD/KEV, exemple de signature).
- **Vérification sans réseau** : `npm run verify:automation` exécute **103/103 contrôles** avec dépôts, `fetch` et `lookup` simulés (HMAC, anti-rejeu, corps borné, schémas, anti-SSRF, ingestion nominale/cache/doublon/course/reprise/échecs/URL refusée, journaux). Aucun workflow n8n réel ni écriture en base lors de cette vérification.

---

## Centre de contenu et API publique (Phase 4)

- **Pages publiques localisées** : chaque section existe sous ses deux slugs (`/fr/actualites` ↔ `/en/news`, `/fr/recherche` ↔ `/en/search`, `/fr/vulnerabilites` ↔ `/en/vulnerabilities`, `/fr/categories` ↔ `/en/categories`), avec fiches `[slug]` pour les articles et catégories et `[cveId]` pour les vulnérabilités. Le slug de mauvaise langue redirige en 307 vers le slug canonique en conservant la chaîne de requête (redirection effectuée tôt dans `src/proxy.ts` via `canonicalContentPath()`).
- **Filtres natifs GET** : les listes utilisent des formulaires GET sans JavaScript (`category`, `criticality`, `severity`, `exploited`, `product`, `q`, `from`, `to`, `sort`, `page`), validés par Zod (`src/lib/validation/content.ts`). Les filtres invalides retombent sur des valeurs sûres (aucun 500).
- **Requêtes RLS** : `src/server/queries/{news,categories,vulnerabilities}.ts` lisent au nom de la session, filtrent explicitement `status = 'published'` et s'appuient sur la RLS pour le contenu Premium (les requêtes d'articles filtrent explicitement `status = 'published'`) ; les vulnérabilités sont lues via la RLS publique. Les articles sont localisés via `article_translations` (repli sur la version originale signalé « Version originale »). Les données de contenu absentes produisent des états vides honnêtes ; aucune donnée n'est inventée.
- **Fiche article** : faits confirmés, hypothèses, impacts, publics concernés, recommandations défensives, glossaire, références et liens sources rendus en texte et avec `rel="noopener noreferrer nofollow"` pour les liens externes. L'analyse approfondie (`deep_analysis`) n'est affichée qu'aux rôles **Pro / Business / Admin** ; les autres voient un encart de verrouillage.
- **Rendu et cache** : les coquilles de page restent pré-rendues ; les lectures dynamiques (base) sont encapsulées dans `<Suspense>` avec squelettes dédiés. Conséquence documentée de Cache Components : un `notFound()` déclenché pendant le flux de données renvoie un statut HTTP 200 avec l'interface 404 localisée et `<meta name="robots" content="noindex">`.
- **SEO** : `src/lib/seo.ts` génère `canonical`, `hreflang` (`fr`, `en`, `x-default`) et Open Graph par page ; les pages de recherche et les 404 sont en `noindex`.
- **API publique `/api/v1`** : `GET /api/v1/articles`, `/articles/:slug`, `/categories`, `/vulnerabilities`, `/vulnerabilities/:cveId` (voir [API.md](API.md)). Enveloppes JSON stables, erreurs `400 validation_error` / `404 not_found` / `503 service_unavailable`, `Cache-Control: no-store`, `await connection()` dans chaque handler. L'analyse approfondie n'est renvoyée qu'aux rôles autorisés (session lue côté serveur).
- **Vérifications Phase 4** : build de production (78 pages statiques + routes dynamiques), redirections de slugs avec conservation des requêtes, pages/API avec données réelles temporaires (articles FR/EN, repli de langue, leurre Premium, CVE, filtres et recherche), validations `400`, ressources absentes `404 not_found`, nettoyage complet des données de test. Détail dans [SECURITY.md](SECURITY.md) § 5 et [CHANGELOG.md](CHANGELOG.md).

---

## Base de données et authentification (Phase 3)

### Base de données (PostgreSQL)

- **Tables** dans `public` (langues, catégories et traductions, profils, rôles, préférences, favoris de catégories, abonnements, sources, articles, traductions d'articles, associations article-catégorie, éléments ingérés, analyses IA, vulnérabilités, favoris, historique de lecture, alertes, notifications, abonnés newsletter, journaux d'administration et d'automatisation, vues d'articles).
- **14 types énumérés**, contraintes `CHECK` métier, index sur les colonnes filtrées/triées, recherche plein texte (`tsvector` généré + index GIN) sur les articles.
- **RLS activée sur toutes les tables**, privilèges révoqués puis accordés explicitement (`anon`, `authenticated`, `service_role`). Le rôle utilisateur vit uniquement dans `user_roles` ; les fonctions `is_admin()` et `has_role()` sont `security definer` avec `search_path = ''`.
- **Validation humaine garantie par la base** : un article ne peut être `published` sans `published_at`, `validated_by` et `validated_at` ; une traduction publiée exige `validated_by` et `validated_at`. Les articles `pending_review`, `draft`, `rejected`, `archived` et les contenus premium ne sont jamais visibles des rôles non autorisés.
- **À l'inscription**, le trigger `handle_new_user()` crée automatiquement le profil, le rôle `free`, les préférences et l'abonnement `free` actif.
- **Aucune extension** requise : validation d'e-mail par contrainte `CHECK` et normalisation en minuscules (pas de `citext`).
- Migrations versionnées dans `database/`, appliquées par `npm run db:setup`.
- Détail complet (colonnes, politiques, matrice RLS) : [DATABASE.md](DATABASE.md).

### Authentification

- **Connexion e-mail + mot de passe**, **inscription** (nom affiché facultatif, 2–80 caractères), **mot de passe oublié**, **réinitialisation** et **déconnexion**, en français et en anglais.
- **Politique de mot de passe** : 12 caractères minimum, 72 octets UTF-8 maximum, au moins une majuscule, une minuscule et un chiffre ; confirmation identique requise. La réutilisation du mot de passe actuel est refusée.
- **Validation Zod** côté serveur pour chaque Server Action ; les messages renvoyés sont des codes traduits dans l'interface.
- **Anti-énumération** : identifiants invalides → message générique unique ; inscription d'une adresse déjà connue et demande de réinitialisation → réponse générique identique.
- **Anti open redirect** : `sanitizeNextPath()` n'accepte que des chemins internes à la locale courante (rejette schémas, `//`, antislashs, caractères de contrôle, autres locales), longueur maximale 512.
- **Session** : cookie `httpOnly`, `SameSite=Lax`, `Secure` lorsque `NEXT_PUBLIC_APP_URL` est en HTTPS. La session est enregistrée en base et relue à chaque page ; `src/proxy.ts` la prolonge.
- **Lien de confirmation** `/{locale}/auth/callback` : jeton valable 24 heures, réponse toujours en `Cache-Control: no-store`.
- **Réinitialisation** : lien valable une heure, utilisable une fois ; après succès, toutes les sessions du compte sont fermées.
- **Protection serveur** : le proxy effectue une redirection optimiste, mais chaque page protégée revérifie la session via `requireUser()` ; `requireAdmin()` protège l'administration. En cas de doute, le rôle le moins privilégié (`free`) est retenu.
- **Pages privées** (connexion, inscription, mot de passe, tableau de bord) en `noindex, nofollow`.

### Vérifications réalisées

- `verify:postgres` (551), `verify:connection` (31), `verify:accounts` (39) et `verify:queries` (96) sur des bases PostgreSQL 15 et 19 jetables ; parcours public, membre et administrateur dans Chrome avec Stripe et Resend simulés.
- Voir [SECURITY.md](SECURITY.md) pour le détail des mesures et le journal des vérifications.

### Limites connues à ce stade

- L'envoi réel des e-mails par Resend n'a jamais été essayé, seulement avec un service simulé.
- Aucun hébergeur PostgreSQL réel n'a été essayé : l'installation en ligne est vérifiée sur un serveur local, avec un compte aux droits réduits.
- Pas encore de contenu éditorial publié en base (les pages affichent des états vides honnêtes). La couche IA (Phase 5) et l'automatisation n8n (Phase 6) sont livrées et vérifiées avec des mocks, sans appel payant réel ni workflow n8n exécuté (administration en Phase 7) ; paiements et PWA restent prévus aux Phases 9 à 12.

---

## Identité visuelle et design system (Phase 2)

- **Palette** : bleu nuit quasi noir (`#04070f`), surfaces `#0a1122` / `#0f1830`, lignes `#1b2744`, texte `#f1f5ff`, texte secondaire `#93a4c8`, accent électrique `#2f6bff`, accent clair `#7ba0ff`, et `#2459e6` pour les fonds portant du texte blanc (contraste AA).
- **Typographie** : Geist (interface) et Geist Mono (libellés techniques), chargées via `next/font/google`.
- **Composants** : `buttonVariants()` (`primary` / `secondary` / `ghost`), `Badge`, `SectionHeading`, `LogoMark`, `Wordmark`, `SiteHeader` avec menu mobile accessible et emplacements d'authentification (bureau et mobile), `SiteFooter`, sections d'accueil (`Hero`, `PipelinePanel`, `TrustStrip`, `PlatformSection`, `NewsSection`, `CategoriesSection`, `MethodSection`).
- **Authentification** : composants dédiés dans `src/components/auth/` (champs accessibles, affichage/masquage du mot de passe, alertes `role="alert"` / `role="status"`, bouton de soumission avec état en attente), contenu protégé dans `src/components/dashboard/`.
- **Mouvement** : animations d'apparition et défilement fluide activés uniquement si `prefers-reduced-motion` ne les désactive pas.
- **Accessibilité** : lien d'évitement, focus visibles, contrastes AA (Lighthouse accessibilité 100 en Phase 2), `aria-*` sur le menu mobile, erreurs de champs reliées en `aria-describedby` / `aria-invalid`, structure de titres hiérarchisée.
- **Contenu** : la page d'accueil ne décrit que des éléments réels du produit ; le centre de news affiche un état vide explicite (« Publications à venir ») tant qu'aucun article validé n'existe. Les douze catégories de la base sont `vulnerabilities`, `ransomware-malware`, `threat-actors`, `network`, `cloud`, `application`, `supply-chain`, `ai`, `data-privacy`, `industrial`, `regulation`, `incident-response` (libellés FR/EN en base) ; Leurs pages dédiées sont en place depuis la Phase 4 (`/fr/categories` et `/en/categories`).

---

## Documentation

| Document                           | Contenu                                                                     |
| ---------------------------------- | --------------------------------------------------------------------------- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Architecture applicative, rendu, i18n, authentification, IA, automatisation |
| [DATABASE.md](DATABASE.md)         | Schéma PostgreSQL réel, relations, index, politiques RLS, vérification      |
| [SECURITY.md](SECURITY.md)         | Mesures en place (Phases 1–6), résultats des tests, contrôles planifiés     |
| [API.md](API.md)                   | Conventions et endpoints `/api/v1`                                          |
| [DEPLOYMENT.md](DEPLOYMENT.md)     | Environnements, base PostgreSQL, services, dépannage                        |
| [docs/SERVEUR.md](docs/SERVEUR.md) | Installation sur un serveur personnel, sauvegardes et mises à jour          |
| [CHANGELOG.md](CHANGELOG.md)       | Journal des modifications                                                   |

---

## Feuille de route

| Phase | Contenu                             | Statut                                                           |
| ----- | ----------------------------------- | ---------------------------------------------------------------- |
| 1     | Architecture et initialisation      | **Terminée**                                                     |
| 2     | Identité visuelle et interface      | **Terminée**                                                     |
| 3     | Base de données et authentification | **Terminée**                                                     |
| 4     | Système d'actualités                | **Livrée — en attente de validation**                            |
| 5     | Intelligence artificielle           | **Livrée — en attente de validation**                            |
| 6     | Automatisation n8n                  | **Livrée — en attente de validation**                            |
| 7     | Administration                      | **Livrée — en attente de validation**                            |
| 8     | Comptes utilisateurs                | **Livrée** — en attente de validation                            |
| 9     | Abonnements et paiements (Stripe)   | **Livrée**                                                       |
| 10    | PWA                                 | **Livrée** (vrais téléphones à essayer)                          |
| 11    | Sécurité et tests                   | **Livrée**                                                       |
| 12    | Déploiement                         | **En cours** : voir `docs/MISE-EN-LIGNE.md` et `docs/SERVEUR.md` |

---

## Règles du projet

1. **Aucune donnée fictive** : pas de fausses actualités, CVE, victimes ou métriques.
2. **Validation humaine obligatoire** avant toute publication d'un contenu généré par IA.
3. **RLS toujours activée** sur toutes les tables, sans exception.
4. **Secrets uniquement côté serveur** ; jamais dans le code client.
5. **Budget maîtrisé** : plafond mensuel IA, pas de dépense payante sans validation.

---

© CyberBrief AI — Projet privé, tous droits réservés.
