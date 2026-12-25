# Changelog

Toutes les modifications notables de CyberBrief AI sont documentées dans ce fichier.

Le format suit [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et le projet respecte le [versionnage sémantique](https://semver.org/lang/fr/).

## [Non publié]

### Sécurité

- **Installation sur un serveur personnel** (Ubuntu ou Debian), en alternative à Vercel : guide [`docs/SERVEUR.md`](docs/SERVEUR.md).
  - **`deploy/server.sh`** installe le site, PostgreSQL, n8n et le HTTPS avec Docker, puis gère réglages, mises à jour, sauvegardes, restauration et état.
  - **Seul Caddy est ouvert à internet.** La base n'a aucun port ; n8n s'ouvre par un tunnel SSH et utilise une base à part.
  - **Sauvegarde chaque nuit**, 14 gardées. Une sauvegarde abîmée est refusée avant de toucher aux données.
  - **Garde-fou** : `DATABASE_PRIVATE_NETWORK=1` accepte une base sans chiffrement, seulement sur le réseau privé de Docker.
  - `tests/server/essai.sh` fait l'installation complète sur une machine jetable de GitHub (`.github/workflows/serveur.yml`). `verify:connection` **31/31**, `verify:deployment` **23/23**. **Aucun vrai serveur n'a encore été essayé.**
- **PostgreSQL à la place de Supabase, étape 3 sur 3 : Supabase est retiré.** Toutes les pages, l'administration, l'IA, n8n, les e-mails, les notifications et les abonnements lisent et écrivent directement dans PostgreSQL ; les deux bibliothèques Supabase, leurs clés et `verify:db` disparaissent. Les migrations passent dans `database/`, sans changement de contenu.
  - **Nouvelle migration `20261224233000`** : les traitements de confiance passent par une règle sur chaque table, et non plus par un droit que certains hébergeurs refusent.
  - **`npm run db:setup -- --online`** installe la base chez un hébergeur, avec un chiffrement toujours vérifié. Le garde-fou de mise en ligne exige `DATABASE_URL` et `AUTH_SECRET`, et refuse le compte administrateur.
  - **Ce qui change à l'écran** : la recherche n'est plus limitée à 120 résultats ; une page au-delà de la dernière est vide au lieu d'être « indisponible » ; dans une catégorie, chaque article montre toutes ses catégories.
  - **Pages légales** : Supabase n'y figure plus, Resend y est cité pour les e-mails de compte. `LEGAL_HOST` doit aussi nommer l'hébergeur de la base.
  - `verify:queries` **96/96** (nouveau), `verify:postgres` **551/551**, `verify:connection` **27/27** et `verify:accounts` **39/39** sur PostgreSQL 15 et 19 ; parcours vérifiés dans Chrome avec Stripe et Resend simulés. **Les comptes et contenus de l'ancien projet Supabase ne sont pas repris. Aucun hébergeur réel n'a été essayé.**
- **PostgreSQL à la place de Supabase, étape 2 sur 3** : inscription, connexion, sessions, mot de passe oublié et suppression du compte passent sur PostgreSQL avec Better Auth, ainsi que la limitation des abus et l'écriture des abonnements. `verify:accounts` **39/39** ; parcours complet vérifié dans Chrome avec un Resend simulé. Les anciens comptes ne sont pas repris. **Les autres pages lisent encore Supabase.**
- **PostgreSQL à la place de Supabase, étape 1 sur 3** : installation de la base en une commande (`npm run db:setup`) et accès direct où chaque demande choisit son identité, le compte du site n'ayant aucun droit propre. Les 415 contrôles SQL passent sur le nouveau socle ; `verify:connection` **24/24**. Le site utilise encore Supabase.
- **Pages légales** : mentions légales, confidentialité et conditions, en français et en anglais, liées depuis le pied de page, l'inscription et les tarifs. L'identité de l'éditeur vient des variables `LEGAL_*` : sans elle, les pages et leurs liens n'existent pas en ligne ; un brouillon reste lisible en développement. Stripe, Resend et les notifications n'y sont cités que s'ils sont branchés. `verify:legal` **15/15**, `verify:deployment` **20/20**. **Textes non relus par un juriste.**
- **Phase 12, préparation de la mise en ligne** : liste ordonnée (`docs/MISE-EN-LIGNE.md`), `robots.txt`, plan du site (contenus publics et gratuits, dans les deux langues), pages d'erreur en français et en anglais, et garde-fou qui arrête la publication en production si une variable manque, est mal formée ou expose une clé secrète. `verify:deployment` **17/17** ; pages d'erreur vérifiées dans Chrome avec des pannes provoquées. **Rien n'est déployé**, et les pages légales restent à écrire.
- **Adresse des visiteurs transmise à Supabase** : connexion, inscription, mot de passe oublié, liens reçus par e-mail et renouvellement de session portent l'adresse du visiteur, pour que Supabase ne compte plus tout le site comme une seule personne. La clé secrète ne sert qu'à ces appels ; les données passent toujours par la clé publique et la RLS. Demande un réglage Supabase (`DEPLOYMENT.md` § 4.14). `verify:security` **31/31** ; appels vérifiés avec Chrome et un Supabase simulé, **pas encore avec le vrai**.
- **Phase 11, tranche 3 : contrôles automatiques** : à chaque envoi de code, GitHub lance le linter, les types, les 9 suites sans réseau et la construction, applique toutes les migrations sur un PostgreSQL 17 jetable avec les tests de droits et de règles (`npm run verify:postgres`, **415/415** en local sur PostgreSQL 15), et cherche des clés secrètes dans tout l'historique (`npm run verify:secrets`, aucune trouvée). Six migrations sabotées exprès sont toutes refusées. **Pas encore lancé sur GitHub.**
- **Phase 11, tranche 2 : règles du navigateur (CSP)** : aucun script, image, cadre ou envoi de données vers un autre site ; code interdit dans les attributs HTML ; formulaires vers le site et Stripe seulement. Sans nonce, pour garder les pages préparées à l'avance : un script écrit en entier dans une page n'est pas bloqué. Aucune migration. `verify:security` **22/22** ; pages publiques, espace personnel, administration et paiement parcourus sans blocage dans Chrome sur un build de production local, injections tentées. **Firefox et Safari pas essayés.**
- **Phase 11, tranche 1 : limitation des abus** : connexion, inscription, mot de passe oublié, suppression de compte et API publique de lecture (`429` avec `Retry-After`). Adresses IP et e-mails gardés sous forme d'empreintes. Migration `20261224230000` à appliquer **avant** le déploiement (`DEPLOYMENT.md` § 4.14) ; sans elle, le site fonctionne mais ne limite rien. `verify:security` **16/16** alors (mocks uniquement) ; migration (12 règles, essais simultanés) et chaque limite vérifiées sur une base PostgreSQL locale jetable et dans Chrome, avec un Supabase simulé.
- **Newsletter** : les administrateurs ne peuvent plus modifier un abonné par l'API Supabase, donc plus confirmer une adresse à la place de son titulaire, une fois la migration `20261224210000` appliquée.
- **Notifications** : les administrateurs ne peuvent plus lire celles des autres par l'API Supabase, une fois la migration `20261224180000` appliquée.
- **Données de lecture** : les administrateurs ne peuvent plus lire celles des autres par l'API Supabase, une fois la migration `20261224170000` appliquée (`DEPLOYMENT.md` § 4.9).
- **Analyse approfondie lisible sans droit** : celle d'un article publié non Premium pouvait être lue avec la clé publique, directement sur l'API Supabase. Elle n'est plus lisible que par le serveur, qui la fournit aux rôles Pro, Business et Admin. **Effectif seulement après la migration `20261224160100`.**

### Ajouté

- **Phase 10, tranche 2 : notifications sur l'appareil** : carte dans **Alertes**, activation par appareil, articles regroupés, arrêt à la déconnexion. Le workflow n8n des e-mails d'alerte les envoie aussi : rien à importer de plus. Nouvelle dépendance `web-push`. Migration `20261224220000` à appliquer **avant** le déploiement et deux clés à créer (`DEPLOYMENT.md` § 4.13). `verify:push` **16/16** (mocks uniquement) ; migration (28 contrôles) et parcours vérifiés sur une base PostgreSQL locale jetable et dans Chrome, avec un service d'envoi simulé. **Jamais essayé avec les vrais services de Google, Apple, Mozilla ou Microsoft, ni sur un vrai téléphone.**
- **Phase 10, tranche 1 : site installable** : manifeste, icônes, carte « Installer l'application » dans les réglages et page de secours quand le site est injoignable. Aucun cache : rien n'est gardé sur l'appareil. Aucune migration. `verify:pwa` **20/20** ; installation possible et coupure de connexion vérifiées dans Chrome, sur un build de production local. **Pas encore installé sur un vrai téléphone.**
- **Phase 9, tranche 3 : newsletter du jeudi** : inscription en pied de page sans compte, confirmation par e-mail, sélection automatique des 10 articles les plus critiques de la semaine, désinscription sans connexion, chiffres dans le suivi administrateur. Le workflow n8n des alertes l'envoie aussi : rien à importer de plus. Migration `20261224210000` à appliquer **avant** le déploiement (`DEPLOYMENT.md` § 4.12). `verify:emails` **39/39** (mocks uniquement) ; migration (38 cas) et parcours vérifiés sur une base PostgreSQL locale jetable et dans un navigateur, avec un Resend simulé. **Jamais essayé avec un vrai compte Resend ni une vraie instance n8n.**
- **Phase 9, tranche 2 : e-mails d'alerte par Resend** : réglage par compte (aucun, dès la publication, chaque jour, chaque semaine), un seul e-mail groupé, désinscription sans connexion, envoi déclenché par un nouveau workflow n8n. Migration `20261224200000` à appliquer **avant** le déploiement (`DEPLOYMENT.md` § 4.11) ; elle désactive les e-mails pour tous les comptes, car personne ne les avait encore choisis. `verify:emails` **27/27** (mocks uniquement) ; migration, reprises et parcours vérifiés sur une base PostgreSQL locale jetable et dans un navigateur, avec un Resend simulé. **Jamais essayé avec un vrai compte Resend ni une vraie instance n8n.**
- **Phase 9, tranche 1 : abonnements Pro par Stripe** : page des tarifs, paiement et espace client hébergés par Stripe, accès ouvert ou retiré par les messages signés, abonnement annulé avant la suppression d'un compte. Migration `20261224190000` à appliquer **avant** le déploiement (`DEPLOYMENT.md` § 4.10). `verify:billing` **42/42**, `verify:account` **42/42** (mocks uniquement) ; migration et parcours vérifiés sur une base PostgreSQL locale jetable et dans un navigateur, avec un Stripe simulé. **Jamais essayé avec un vrai compte Stripe.**
- **Phase 8, tranche 3 : alertes sur le site** : alertes, notifications et cloche dans l'en-tête. Migration `20261224180000` à appliquer **avant** le déploiement (`DEPLOYMENT.md` § 4.9). `verify:account` **41/41**, `verify:admin` **75/75** (mocks uniquement) ; migration, 18 cas de correspondance et parcours vérifiés sur une base PostgreSQL locale jetable et dans un navigateur.
- `verify:db` : 3 contrôles ajoutés (263). **Pas encore exécuté** sur le Supabase hébergé.
- **Phase 8, tranche 2 : préférences et compte** : réglages, catégories suivies, « Ma veille » et suppression du compte. `npm run verify:account` : **31/31** (mocks uniquement) ; migration et parcours vérifiés sur une base PostgreSQL locale jetable et dans un navigateur, avec un service d'authentification simulé.
- **Phase 8, tranche 1 : favoris et historique de lecture**, avec leurs pages et un nouveau tableau de bord. Aucune migration. `npm run verify:account` : **16/16** (mocks uniquement) ; parcours vérifié dans un navigateur sur une base PostgreSQL locale jetable, pas sur le Supabase hébergé.
- **Phase 7, tranche 3** : utilisateurs et rôles, catégories, traductions anglaises préparées par l'IA et publiées par un administrateur. Deux migrations à appliquer dans l'ordre (`DEPLOYMENT.md` § 4.8).
- Contrôles après la tranche 3 : `verify:admin` **71/71**, `verify:ai` **151/151**, `verify:automation` **103/103** (mocks uniquement). Migrations et parcours vérifiés sur une base PostgreSQL locale jetable et dans un navigateur, avec un fournisseur d'IA simulé.
- `verify:db` : 10 contrôles ajoutés (260). **Pas encore exécuté** sur le Supabase hébergé.
- **Phase 7, tranche 2 : sources et suivi** : ajout, modification et désactivation des sources (`/{locale}/admin/sources`) ; coût IA du mois, éléments reçus, analyses en échec et journaux n8n (`/{locale}/admin/monitoring`). Aucune migration.
- **Workflow n8n** : un journal signé par exécution (réussite, partiel, échec) ; un élément refusé n'interrompt plus les autres. Workflow à réimporter ; non testé dans une instance n8n réelle.
- Contrôles après la tranche 2 : `verify:admin` **51/51**, `verify:ai` **134/134**, `verify:automation` **103/103** (mocks uniquement).
- **Phase 7, tranche 1 : relecture des articles** (`/{locale}/admin`) : liste filtrable, fiche avec la source d'origine, correction, publication, rejet motivé et dépublication. Rôle revérifié à chaque action, trace dans `admin_logs`, détection des modifications simultanées. Aucune migration.
- `npm run verify:admin` : **39/39** contrôles (mocks uniquement). Parcours complet vérifié dans un navigateur sur une base PostgreSQL locale jetable avec les migrations du projet ; non vérifié sur le Supabase hébergé.
- Procédure pour nommer le premier administrateur (`DEPLOYMENT.md` § 4.7).

### Corrigé

- **Sélecteur de langue** : il renvoyait toujours à l'accueil. Il ouvre maintenant la page équivalente, avec ses filtres, sa recherche et le jeton de désinscription ; la page demandée avant connexion (`suivant`) est traduite. Avant l'hydratation ou sans JavaScript, les liens passent par `GET /api/v1/language`, qui retrouve la page d'origine. `verify:account` **50/50** ; vérifié dans un navigateur avec un Supabase simulé.
- **Erreurs `Date.now()` dans les journaux** : chaque page ouverte ou préchargée par un utilisateur connecté en produisait une. Le client Supabase serveur attend maintenant `io()` avant de lire la session.
- **En-tête** : il débordait sur les écrans de 1024 px environ pour un utilisateur connecté. « Se déconnecter » y est réduit à son icône, et « Tableau de bord » aussi sous 1280 px.
- **Filtre par catégorie sans effet** : les pages de catégorie, le filtre des actualités, l'API et « À lire également » renvoyaient les articles de toutes les catégories. La jointure est maintenant imposée à chaque niveau.
- **Plafond de budget IA** : la dépense du mois était lue en une requête, que Supabase borne à 1 000 lignes par défaut ; au-delà, elle était sous-estimée. Elle est maintenant lue en entier, sinon l'analyse est refusée.
- **Langue affichée** : un article issu d'une source anglaise mais rédigé en français n'était pas signalé comme tel sur `/en`, et l'était à tort sur `/fr`.
- **« Mis à jour le »** n'apparaît plus lorsque la date est celle de la publication.

- **Ingestion bloquée** (`src/server/automation/ingest.ts`, `repository.ts`) : un élément resté en `processing` plus de 15 minutes après une interruption est désormais repris au lieu d'être traité indéfiniment comme un doublon. La reprise est réservée de façon atomique (statut et `attempts` inchangés) ; le début de traitement est stocké dans `raw_payload.processingStartedAt`, sans migration.
- **Analyse interrompue avant la création de l'article** (`src/server/ai/analyze.ts`) : une analyse `completed` sans article ne compte plus comme cache ; l'article existant est retrouvé, sinon l'analyse est relancée.
- **Coût IA sous-estimé** (`src/server/ai/analyze.ts`, `src/lib/ai/openai.ts`) : les tokens de toutes les réponses reçues sont cumulés, y compris les réponses OpenAI non conformes, dont l'usage était perdu. Un appel interrompu (timeout, erreur réseau) reste non compté.

### Vérifié

- `npm run verify:ai` : **129/129** ; `npm run verify:automation` : **97/97** (mocks uniquement).

## [0.6.0] — 2026-12-18 — Phase 6 : automatisation n8n (webhooks signés, anti-SSRF, ingestion idempotente)

### Ajouté

- **Authentification des webhooks** (`src/lib/automation/hmac.ts`, `src/lib/automation/webhook.ts`) : en-têtes `X-CyberBrief-Timestamp` (Unix secondes) et `X-CyberBrief-Signature` (HMAC SHA-256 hexadécimal de `${timestamp}.${corps brut}`, préfixe `sha256=` accepté), tolérance anti-rejeu ±300 s, comparaison `timingSafeEqual` ; lecture du corps brut en flux bornée (128 Ko pour l'ingestion, 32 Ko pour les journaux, `413 payload_too_large`).
- **Validation stricte** (`src/lib/automation/schemas.ts`) : schémas Zod fermés (aucun champ inconnu) pour l'ingestion (`sourceSlug`, `url` HTTPS sans identifiants, `title`, `excerpt`, `content` borné, `publishedAt` ISO avec fuseau, `originalLocale`, `kind`, `cveIds`, `analysisLevel` optionnel) et les journaux (`runId`, `workflowName`, `status`, références optionnelles UUID) ; niveau d'analyse par défaut `technical_analysis` pour avis/vulnérabilités/rapports et `quick_summary` pour les actualités ; `deep_analysis` uniquement sur demande explicite.
- **Protection anti-SSRF** (`src/lib/security/url-verification.ts`) : HTTPS uniquement (port 443, sans identifiants intégrés), blocage des hôtes locaux/internes, résolution DNS puis refus de toutes les adresses privées, boucle locale, lien-local, métadonnées cloud, multicast ou réservées (IPv4/IPv6, IPv4 mappée, NAT64, 6to4, ULA…) ; redirections suivies manuellement (3 maximum) et revalidées à chaque saut ; délai global 8 s et réponse bornée à 1 Mo ; `fetch` et `lookup` injectables.
- **Ingestion idempotente** (`src/server/automation/ingest.ts`) : source active obligatoire, normalisation d'URL et `url_hash` via `computeUrlHash`, déduplication `ingest_items.url_hash` (réponse idempotente `duplicate` sans réseau ni IA), reprise d'un élément `failed` (`attempts` incrémenté), création `ingest_items` en `processing`, appel `analyzeSource()` (article créé uniquement en `pending_review`), mise à jour finale (`processed`, `duplicate`, `failed`) et gestion de `budget_exceeded`, `invalid_input` et `unavailable`.
- **Journalisation** (`src/server/automation/logs.ts`) : insertion dans `automation_logs` après vérification d'existence des références optionnelles (`sourceSlug`, `ingestItemId`, `articleId`) ; réponse `201`.
- **Dépôt et câblage serveur** (`src/server/automation/repository.ts`, `service.ts`, `src/lib/api/automation-webhook.ts`) : écritures `service_role` (`server-only`) sur `sources`, `ingest_items` et `automation_logs` ; `503 service_unavailable` si le secret, le dépôt Supabase ou le fournisseur IA est indisponible.
- **Routes API** : `POST /api/v1/automation/ingest` (`maxDuration = 60`) et `POST /api/v1/automation/logs` (`await connection()`, réponses `200`/`201`, `400 validation_error`, `401 unauthorized`, `413 payload_too_large`, `503 service_unavailable`, `Cache-Control: no-store`).
- **Workflow n8n versionné** (`automation/n8n/cyberbrief-rss-to-ingest.json`, `automation/n8n/README.md`) : planification → flux RSS → normalisation + signature HMAC dans un nœud Code (`crypto`, `$env`) → `POST /api/v1/automation/ingest` ; livré inactif et sans secret ; prérequis Docker, exemple SQL de source et variantes Gmail/NVD/KEV documentés.
- **Vérification dédiée** : `npm run verify:automation` (`scripts/verify-automation.mts`) — **92/92 contrôles** avec dépôts, `fetch` et `lookup` simulés (HMAC, corps borné, schémas, IP privées/publiques, redirections, DNS privé, timeout et taille, ingestion nominale/cache/doublon/course/reprise/échecs/URL refusée, journaux).

### Modifié

- `package.json` / `package-lock.json` : version `0.6.0`, script `verify:automation`.
- `src/lib/api/response.ts` : `apiUnauthorized()` (`401`) et `apiPayloadTooLarge()` (`413`).
- Documentation : `README.md`, `API.md`, `ARCHITECTURE.md`, `SECURITY.md`, `DEPLOYMENT.md`, `CHANGELOG.md`.

### Vérifié

- `npm run verify:automation` : **92/92 contrôles réussis** (mocks uniquement, aucun réseau ni écriture en base).
- `npm run verify:ai` : **121/121 contrôles réussis**.
- `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm audit` : réussis ; sonde `GET /api/v1/health` : `200`, `version: "0.6.0"`, `Cache-Control: no-store`.

### Non réalisé à ce stade

- Aucun workflow n8n réel exécuté, aucun secret de production configuré, aucune source créée en base (exemple SQL fourni dans `automation/n8n/README.md`) ; aucun déploiement (Phase 12).
- Aucun appel réseau réel de vérification d'URL ni déclenchement d'IA payant ; rate limiting applicatif et CSP à nonce restent prévus en Phase 11.

## [0.5.1] — 2026-12-18 — Adaptateur Ollama local (IA gratuite, sans clé)

### Ajouté

- **Fournisseur configurable** (`AI_PROVIDER=openai|ollama`, défaut `openai` pour compatibilité) dans `src/lib/env.server.ts` et `.env.example`.
- **Adaptateur Ollama** (`src/lib/ai/ollama.ts`) : appel `POST {OLLAMA_BASE_URL}/api/chat` (`http://127.0.0.1:11434` par défaut) avec `format` JSON Schema dérivé du schéma Zod par niveau, `stream: false`, `temperature: 0`, `num_predict` borné par `OPENAI_MAX_OUTPUT_TOKENS`, timeout par `AbortSignal`, extraction de `message.content` (JSON brut ou bloc de code), tokens `prompt_eval_count`/`eval_count`, erreurs HTTP et JSON explicites.
- **Variables serveur** : `AI_PROVIDER`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL` (défaut `qwen3:8b`).
- **Câblage serveur** (`src/lib/ai/client.ts`, `src/server/ai/analyze-source.ts`) : `createConfiguredAiClient()`, `getConfiguredAiModel()`, `isAiConfigured()` ; en mode `ollama`, aucune clé requise, tarifs forcés à `0` et clé de masquage nulle. Le plafond mensuel, le cache, les doublons, les retries Zod et la création en `pending_review` restent inchangés.
- **Vérifications** (`scripts/verify-ai.mts`) : **121/121 contrôles** avec `fetch` simulé (requête Ollama, JSON Schema strict, parsing, blocs de code, JSON invalide, erreur HTTP 404, réponse non JSON, bout en bout avec analyse et article `pending_review`).

### Modifié

- `package.json` / `package-lock.json` : version `0.5.1`.
- Documentation : `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `DEPLOYMENT.md`, `API.md`, `CHANGELOG.md`.

### Vérifié

- `npm run verify:ai` : **121/121 contrôles réussis** (aucun appel réseau réel, aucune écriture en base).
- `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run build` réussis.

## [0.5.0] — 2026-12-18 — Phase 5 : couche IA (analyses structurées, validation humaine obligatoire)

### Ajouté

- **Dépendances** : `openai` (`^7.79.0`) côté serveur, `tsx` (dev) pour la vérification de la couche IA.
- **Couche IA pure et testable** (`src/lib/ai/*`) :
  - `schemas.ts` : schémas Zod stricts par niveau (`quick_summary`, `technical_analysis`, `deep_analysis`), compatibles JSON Schema strict, et schéma d'entrée `analyzeSourceInputSchema` (URL source `https://` obligatoire, UUID, locale, bornes) ;
  - `prompts.ts` : `PROMPT_VERSION = "2026-12-18.1"`, prompt système avec règles absolues (contenu externe non fiable, aucune invention de fait/CVE/URL, catégories fermées, barème de criticité) et prompt utilisateur encadrant toutes les données externes par des balises à **nonce aléatoire** ; pseudo-balises retirées, contenu borné à 12 000 caractères ;
  - `client.ts` (`server-only`) : SDK OpenAI en Responses API (`responses.parse` + `zodTextFormat`), `store: false`, `maxRetries: 0`, timeout configurable ; aucun client sans `OPENAI_API_KEY` ;
  - `sanitize.ts` : nettoyage des textes et caractères de contrôle, listes dédupliquées/plafonnées, références limitées à l'URL source et aux URL `https://` réellement présentes dans la source, identifiants CVE conservés uniquement s'ils sont cités dans la source, champs d'analyse forcés à `null` hors niveau, assainissement des messages d'erreur (clés/jetons masqués) ;
  - `fingerprint.ts` : normalisation d'URL (HTTPS, sans ancre ni paramètres de suivi), empreinte SHA-256 de cache/déduplication, hash d'URL, slug d'article lisible suffixé par l'empreinte ;
  - `pricing.ts` : estimation du coût en USD à partir des tokens et des tarifs configurés ;
  - `types.ts` : interface `AiClient` pour l'injection de dépendances.
- **Orchestration serveur** (`src/server/ai/*`) :
  - `analyze.ts` : cœur `analyzeSource(input, deps)` indépendant du fournisseur et de la base, avec résultats typés (`invalid_input`, `unavailable`, `budget_exceeded`, `cached`, `duplicate`, `failed`, `analyzed`) ; plafond mensuel vérifié avant appel, cache par empreinte, blocage si un article existe déjà pour la même URL source, retries bornés avec note de correction, échec journalisé en `ai_analyses` (`failed`) sans article ;
  - `repository.ts` (`server-only`) : dépôt Supabase `service_role` (coût mensuel, cache via `content->>fingerprint`, article par URL source, catégorie, slug, insertion `ai_analyses` puis `articles`, liaison article/catégorie) ;
  - `analyze-source.ts` (`server-only`) : câblage environnement + client OpenAI + dépôt, point d'entrée pour le futur webhook d'ingestion (Phase 6) et l'administration (Phase 7).
- **Garantie de non-publication** : un article généré est créé uniquement en statut `pending_review`, avec `published_at`, `created_by`, `validated_by` et `validated_at` à `null` ; `is_premium = true` pour le niveau `deep_analysis` ; `original_content` tronqué à 4 000 caractères.
- **Variables d'environnement** (`src/lib/env.server.ts`, `.env.example`) : `OPENAI_MODEL` (défaut `gpt-5-mini`), `OPENAI_BASE_URL`, `OPENAI_TIMEOUT_MS`, `OPENAI_MAX_OUTPUT_TOKENS`, `OPENAI_MAX_ATTEMPTS`, `OPENAI_INPUT_PRICE_PER_MTOK`, `OPENAI_OUTPUT_PRICE_PER_MTOK`, en plus de `OPENAI_API_KEY` et `OPENAI_MONTHLY_BUDGET_USD`.
- **Vérification dédiée** : `npm run verify:ai` (`scripts/verify-ai.mts`) — **98/98 contrôles** avec client et dépôt simulés, sans appel OpenAI ni écriture en base (prompts/délimitation, schémas, nettoyage CVE/URL, empreinte, coût, retries, échecs, plafond, cache, doublon, slug, statut `pending_review`).

### Modifié

- `package.json` : version `0.5.0`, script `verify:ai`.
- Documentation : `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `DATABASE.md`, `DEPLOYMENT.md`, `CHANGELOG.md`.

### Vérifié

- `npm run verify:ai` : **98/98 contrôles réussis** (mocks uniquement).
- `npm run lint`, `npm run typecheck`, `npm run build` réussis ; `GET /api/v1/health` renvoie `version: "0.5.0"`.
- Filtre PostgREST `content->>fingerprint` et schéma existant validés en lecture sur le projet Supabase hébergé (aucune migration nécessaire).

### Non réalisé à ce stade

- Aucun appel OpenAI payant réel n'a été effectué ; la couche attend la clé et l'activation explicite.
- Aucun déclencheur automatique (webhook n8n en Phase 6) ni interface d'administration (Phase 7) ; aucune route publique ne lance d'analyse payante.

## [0.4.0] — 2026-12-17 — Phase 4 : centre de contenu localisé et API publique

### Ajouté

- **Pages publiques localisées FR/EN** (`src/app/[locale]/*`, vues partagées dans `src/components/content/*`) :
  - actualités `/fr/actualites` et `/en/news` (liste paginée, filtres catégorie, criticité, période, tri) et fiche article `/fr/actualites/:slug` / `/en/news/:slug` (contenu localisé ou repli sur l'original signalé, faits confirmés, hypothèses, impacts, publics concernés, recommandations défensives, glossaire, références, articles associés, analyse approfondie verrouillée hors rôles Pro/Business/Admin) ;
  - recherche `/fr/recherche` et `/en/search` (`?q=`, plein texte + traductions publiées, `noindex`) ;
  - catégories `/fr/categories` et `/en/categories`, fiche catégorie `/fr/categories/:slug` et `/en/categories/:slug` ;
  - vulnérabilités `/fr/vulnerabilites` et `/en/vulnerabilities` (filtres sévérité, exploitation active, produit, période, tri) et fiche CVE `/fr/vulnerabilites/:cveId` / `/en/vulnerabilities/:cveId` (CVSS, vecteur, produits/versions, remédiation, correctifs, sources officielles).
  - Formulaires de filtres GET natifs, pagination, squelettes de chargement, états vides honnêtes et panneaux d'indisponibilité ; aucune donnée fictive.
- **Redirections canoniques** : `canonicalContentPath()` dans `src/lib/content/paths.ts` et branchement dans `src/proxy.ts` ; les slugs de mauvaise langue (`/fr/news` → `/fr/actualites`, `/en/actualites` → `/en/news`, `/en/recherche` → `/en/search`, `/fr/vulnerabilities` → `/fr/vulnerabilites`, y compris sous-chemins) redirigent en 307 vers le slug canonique en conservant la chaîne de requête.
- **Couche serveur** (`src/server/queries/*`) : requêtes RLS par requête (`news.ts`, `categories.ts`, `vulnerabilities.ts`), filtrage explicite `status = 'published'` pour les articles, localisation via `article_translations` avec repli original, recherche plein texte `search_vector` + traductions, détection de doublons/associations, états `ok` / `not_found` / `unavailable`.
- **Validation et contenus** (`src/lib/validation/content.ts`, `src/lib/content/*`) : schémas Zod stricts des paramètres d'API (`safeParseQuery`) et parseurs tolérants des filtres de pages, validation des dates UTC, slugs, identifiants CVE, pagination ; lecture défensive des champs `jsonb` (`structure.ts` : URL `https://` uniquement, listes plafonnées, textes nettoyés) et formatage (`format.ts`).
- **SEO** (`src/lib/seo.ts`) : métadonnées `canonical`, `hreflang` (`fr`, `en`, `x-default`), Open Graph et Twitter par page ; `noindex` sur la recherche et les 404.
- **API publique `/api/v1`** (`src/app/api/v1/*`, `src/lib/api/*`) :
  - `GET /api/v1/articles` (filtres `locale`, `category`, `criticality`, `q`, `from`, `to`, `sort`, `page`, `limit`) ;
  - `GET /api/v1/articles/:slug` (`?locale=`, analyse approfondie selon le rôle serveur, `availableLocales`, `deepAnalysisLocked`) ;
  - `GET /api/v1/categories` (`?locale=`) ;
  - `GET /api/v1/vulnerabilities` (`severity`, `exploited_in_wild`, `product`, `from`, `to`, `sort`, `page`, `limit`) ;
  - `GET /api/v1/vulnerabilities/:cveId` (identifiant insensible à la casse) ;
  - enveloppes `{ data, pagination?, meta? }`, erreurs `{ error: { code, message, details? } }` (`400 validation_error`, `404 not_found`, `503 service_unavailable`), `Cache-Control: no-store`, `await connection()` dans chaque handler, sérialiseurs sans champs internes.
- **Navigation et contenus FR/EN** : liens du centre de contenu dans l'en-tête et le pied de page, métadonnées de layout restaurées, traductions FR/EN complètes des nouvelles pages (`src/messages/fr.json`, `src/messages/en.json`).

### Modifié

- `package.json` : version `0.4.0`.
- `src/app/[locale]/layout.tsx`, `src/components/layout/site-footer.tsx` : navigation vers les pages de contenu, métadonnées.
- `src/proxy.ts` : redirection canonique des slugs de contenu avant la suite du pipeline (session, i18n).
- `src/messages/fr.json`, `src/messages/en.json` : libellés de contenu, filtres, états vides, erreurs et SEO.
- Documentation : `README.md`, `ARCHITECTURE.md`, `API.md`, `SECURITY.md`, `CHANGELOG.md`.

### Vérifié

- `GET /api/v1/health` : `200`, `version: "0.4.0"`, `Cache-Control: no-store`.
- Redirections de slugs par le proxy (307, query string conservée) vérifiées sur 7 cas FR/EN (listes, recherche, vulnérabilités, sous-chemins).
- Scénario de bout en bout sur build de production avec données de test temporaires (2 articles FR/EN dont un repli, traduction EN, catégorie, leurre Premium, 1 CVE, utilisateur) puis nettoyage complet : **58/58 contrôles réussis** — listes, fiches, repli de langue, verrouillage Premium, catégories, recherche FR/EN, filtres, fiche CVE, API (enveloppes, filtres, recherche, tri, rôles, champs internes, `no-store`), niveaux `400`/`404`/`503`.
- Pages sans données publiées : états vides honnêtes, `canonical`/`hreflang` corrects, recherche en `noindex` ; fiches absentes streamées en HTTP 200 avec interface 404 localisée et `noindex` (comportement Cache Components documenté).
- `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run build` réussis (78 pages générées, routes `/api/v1/*` dynamiques).

### Non réalisé à ce stade

- Aucune publication éditoriale réelle dans la base hébergée (les pages et l'API renvoient des états vides).
- Pas de cache serveur `use cache` sur le contenu ni de revalidation par tags (pourra être ajouté avec l'administration).
- Aucune intégration IA (Phase 5), automatisation n8n (Phase 6), administration (Phase 7), paiements Stripe (Phase 9), PWA (Phase 10) ni déploiement public (Phase 12).

## [0.3.0] — 2026-12-17 — Phase 3 : base de données et authentification

### Ajouté

- **Base de données PostgreSQL (Supabase hébergé)** : 4 migrations versionnées dans `supabase/migrations/` (fondations, schéma, données de référence, politiques RLS et privilèges), appliquées au projet hébergé.
  - **23 tables** dans `public` : `languages`, `profiles`, `user_roles`, `categories`, `category_translations`, `sources`, `articles`, `article_translations`, `article_categories`, `ingest_items`, `ai_analyses`, `vulnerabilities`, `bookmarks`, `reading_history`, `user_preferences`, `user_favorite_categories`, `alerts`, `subscriptions`, `newsletter_subscribers`, `notifications`, `admin_logs`, `automation_logs`, `article_views`.
  - **14 types énumérés** (`user_role`, `article_status`, `criticality_level`, `cve_severity`, `ai_analysis_level`, `ai_analysis_status`, `translation_status`, `source_kind`, `ingest_status`, `automation_status`, `subscription_status`, `notification_type`, `alert_frequency`, `newsletter_status`).
  - Contraintes métier : publication d'article subordonnée à `published_at`, `validated_by` et `validated_at` ; publication d'une traduction subordonnée à sa validation ; e-mails normalisés en minuscules sans extension (`CHECK`) ; champs JSON `jsonb` vérifiés comme tableaux ou objets ; liens `https://` exigés pour les sources d'articles.
  - Colonne générée `articles.search_vector` (`tsvector`, configuration `simple`) avec index GIN ; index sur les colonnes filtrées et triées.
  - Fonctions et triggers : `set_updated_at()` (11 tables), `is_admin()`, `has_role(user_role[])`, `handle_new_user()` (crée à l'inscription profil, rôle `free`, préférences et abonnement `free`/`active`), `record_article_view(uuid, text)` (empreinte anonyme validée, articles publiés uniquement).
  - **RLS activée sur les 23 tables** avec privilèges révoqués puis accordés explicitement à `anon`, `authenticated` et `service_role`. Le rôle vit dans `user_roles` ; les tables `ingest_items`, `ai_analyses`, `admin_logs`, `automation_logs`, `article_views` et `newsletter_subscribers` ne sont pas modifiables par un client (même admin).
  - Données de référence : langues `fr` (défaut) et `en` ; 12 catégories (`vulnerabilities`, `ransomware-malware`, `threat-actors`, `network`, `cloud`, `application`, `supply-chain`, `ai`, `data-privacy`, `industrial`, `regulation`, `incident-response`) avec 24 traductions FR/EN.
- **Types TypeScript de la base** : `src/types/database.ts` (schéma `public`).
- **Clients Supabase** :
  - `src/lib/supabase/config.ts` : configuration publique et `getSupabaseCookieOptions()` (cookies `httpOnly`, `SameSite=Lax`, `Secure` lorsque `NEXT_PUBLIC_APP_URL` est en HTTPS) ;
  - `src/lib/supabase/server.ts` : `createServerClient` lié aux cookies de la requête ;
  - `src/lib/supabase/client.ts` : client navigateur (non utilisé pour l'authentification actuelle) ;
  - `src/lib/supabase/admin.ts` : client `service_role` (`server-only`).
- **Authentification FR/EN** (`src/lib/auth/*`, `src/lib/validation/auth.ts`, `src/components/auth/*`) :
  - pages `/fr/connexion` et `/en/login`, `/fr/inscription` et `/en/signup`, `/fr/mot-de-passe-oublie` et `/en/forgot-password`, `/fr/reinitialiser-mot-de-passe` et `/en/reset-password`, `/fr/tableau-de-bord` et `/en/dashboard` ; redirection du slug de mauvaise langue vers le slug canonique ;
  - Server Actions `signUpAction`, `loginAction`, `forgotPasswordAction`, `resetPasswordAction`, `signOutAction` avec validation Zod côté serveur, politique de mot de passe (12 caractères min., 72 octets max., majuscule, minuscule, chiffre), anti-énumération, messages génériques et notices `?etat=` ;
  - callback `src/app/[locale]/auth/callback/route.ts` : `error`, échange PKCE `code` ou vérification `token_hash` + `type` autorisé, redirections `307` en `Cache-Control: no-store` ;
  - DAL `src/lib/auth/dal.ts` (`server-only`) : `getCurrentUser()` via `getClaims()`, `requireUser()`, `requireAdmin()` (préparé Phase 7) ;
  - `src/lib/auth/paths.ts` : routes localisées, `sanitizeNextPath()` (anti open redirect), `isProtectedPath()` ;
  - `src/proxy.ts` : rafraîchissement de session Supabase et garde optimiste de l'espace personnel avec report des cookies et en-têtes anti-cache ;
  - échappement React par défaut vérifié avec un nom affiché HTML ; métadonnées `noindex, nofollow` sur les pages privées ;
  - en-tête (`src/components/auth/header-auth.tsx`) : liens Connexion / Inscription pour les visiteurs, Tableau de bord / Déconnexion pour les utilisateurs connectés (bureau et mobile), lus derrière une frontière `Suspense` ;
  - espace personnel (`src/components/dashboard/dashboard-content.tsx`) : salutation, e-mail, rôle, ancienneté, déconnexion, état de chargement dédié.
- **Script de vérification** `scripts/verify-database.mjs` (`npm run verify:db`) : matrice de 250 contrôles base + RLS avec nettoyage complet en fin d'exécution.
- **Documentation** : `README.md`, `DATABASE.md`, `SECURITY.md`, `ARCHITECTURE.md`, `API.md`, `DEPLOYMENT.md`, `CHANGELOG.md`, `.env.example` mis à jour pour la Phase 3.

### Modifié

- `package.json` : version `0.3.0`, script `verify:db`.
- `src/app/[locale]/layout.tsx` : emplacements d'authentification dans l'en-tête derrière `Suspense`.
- `src/components/layout/site-header.tsx` : liens d'authentification (bureau et menu mobile) alimentés par les libellés localisés.
- `src/lib/supabase/server.ts`, `src/lib/supabase/config.ts`, `src/proxy.ts` : options de cookies durcies (`httpOnly`, `SameSite=Lax`, `Secure` conditionnel) partagées.
- Politique de mot de passe et messages d'authentification dans `src/lib/validation/auth.ts`, `src/messages/fr.json`, `src/messages/en.json`.

### Vérifié

- `npm run verify:db` sur le projet Supabase hébergé : **250/250 contrôles réussis** — trigger `handle_new_user()`, matrice RLS des 23 tables (anon, deux `free` distincts, `pro`, `business`, `admin`, compte sans données), fonctions `is_admin()`/`has_role()`, visibilité Premium, contraintes de validation, `record_article_view()` (3 vues valides, empreinte invalide rejetée, brouillon ignoré), refus des écritures directes réservées au serveur, CRUD admin, nettoyage complet vérifié.
- Parcours E2E navigateur (Chrome headless, build de production local sur port 3100, Supabase hébergé) : **111/111 contrôles réussis** — redirections canoniques FR/EN, garde d'accès `307` avec `suivant`, validations, notices, anti open redirect (`https://`, `//`, `/\`, autre langue, `javascript:`), cookies `HttpOnly`/`SameSite` sans vérificateur PKCE résiduel, callback `token_hash` (confirmation d'inscription et récupération), réinitialisation (réutilisation refusée, sessions révoquées, ancien mot de passe refusé, nouveau accepté), déconnexion, échappement XSS d'un nom affiché, en-têtes de sécurité, libellés FR/EN, absence de débordement horizontal de 360 à 1440 px, aucune erreur console.
- `npm run lint`, `npm run typecheck`, `npm run build` réussis.
- `GET /api/v1/health` : `200`, `version: "0.3.0"`, `Cache-Control: no-store`.
- `npm audit` : 0 vulnérabilité.

### Non réalisé à ce stade

- Envoi réel d'e-mails d'inscription et de réinitialisation : dépend de la configuration **Authentication > URL Configuration** et d'un **SMTP personnalisé** dans le Dashboard Supabase (le service intégré renvoie `429 over_email_send_rate_limit`). Les parcours de liens ont été validés via `generateLink` de l'API admin ; le flux PKCE `?code=` est implémenté mais non testé de bout en bout sans e-mail réel.
- Pas de limitation de débit applicative par IP sur les Server Actions (Phase 11), pas de CSP à nonce (Phase 11).
- Aucune page de contenu (actualités, catégories, vulnérabilités) : Phase 4 ; aucune intégration IA (Phase 5), n8n (Phase 6), administration (Phase 7), paiements Stripe (Phase 9), PWA (Phase 10) ni déploiement public (Phase 12).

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
