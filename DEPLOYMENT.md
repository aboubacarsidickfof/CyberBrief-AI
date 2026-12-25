# Déploiement — CyberBrief AI

> **Pour mettre le site en ligne, suivre [`docs/MISE-EN-LIGNE.md`](docs/MISE-EN-LIGNE.md), dans l'ordre.** Ce document-ci détaille chaque service.

> **Statut : aucun déploiement public n'a encore été réalisé.** Le site a besoin d'une base PostgreSQL (données et comptes) ; IA, n8n, Stripe, Resend et notifications s'ajoutent un à un.

---

## 1. Environnements

| Environnement           | Usage         | Hébergement                                             | Données                                    |
| ----------------------- | ------------- | ------------------------------------------------------- | ------------------------------------------ |
| Local                   | Développement | `npm run dev` + PostgreSQL du poste                     | Base d'essai                               |
| Preview                 | Revue de PR   | Vercel Preview                                          | Une autre base en ligne, sans vraie donnée |
| Production              | Public        | Vercel Pro (usage commercial)                           | Base PostgreSQL de production              |
| Production, autre choix | Public        | Son propre serveur ([docs/SERVEUR.md](docs/SERVEUR.md)) | PostgreSQL sur le même serveur             |

---

## 2. Comptes et services externes

| Service             | Nécessaire à  | Plan recommandé                                          | Coût indicatif                          |
| ------------------- | ------------- | -------------------------------------------------------- | --------------------------------------- |
| GitHub              | Toutes        | Free                                                     | 0 $                                     |
| PostgreSQL en ligne | Mise en ligne | PostgreSQL 15 ou plus, sauvegardes comprises             | Selon l'offre, à valider avant de payer |
| Resend              | Mise en ligne | E-mails de compte, alertes et newsletter                 | Offre gratuite limitée                  |
| OpenAI              | Phase 5       | Pay-as-you-go avec plafond mensuel                       | Variable, plafonné (ex. 25 $/mois)      |
| Vercel              | Phase 12      | Hobby (dev), Pro (production commerciale)                | 0 $ puis ~20 $/mois                     |
| n8n                 | Phase 6       | Auto-hébergé Docker (local, puis VPS)                    | 0 $ puis ~5–6 $/mois                    |
| Gmail               | Phase 6       | Compte Google dédié + mot de passe d'application / OAuth | 0 $                                     |
| Stripe              | Phase 9       | Standard                                                 | Commission par transaction              |
| Nom de domaine      | Phase 12      | —                                                        | ~12 $/an                                |

Budget de croisière réaliste au lancement : ~50–60 $/mois + consommation IA plafonnée. **Aucune dépense payante ne doit être engagée sans validation préalable.**

---

## 3. Variables d'environnement

Voir [`.env.example`](.env.example). Récapitulatif :

| Variable                       | Portée      | Phase d'activation                                         | Description                                                                                                                                          |
| ------------------------------ | ----------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL`          | Publique    | 1 (défaut : `http://localhost:3000`)                       | URL canonique sans slash final ; sert aussi aux URL de callback d'authentification et à l'attribut `Secure` des cookies (HTTPS requis en production) |
| `DATABASE_URL`                 | **Serveur** | 3                                                          | Adresse PostgreSQL du compte réservé au site, écrite par `npm run db:setup`                                                                          |
| `AUTH_SECRET`                  | **Serveur** | 3                                                          | Signe les sessions et les liens de confirmation, 32 caractères au moins ; la changer déconnecte tout le monde                                        |
| `AI_PROVIDER`                  | Serveur     | 5                                                          | Fournisseur IA : `openai` (défaut, payant) ou `ollama` (local, gratuit)                                                                              |
| `OPENAI_API_KEY`               | **Serveur** | 5 (optionnelle tant que la couche IA n'est pas déclenchée) | Clé API OpenAI ; requise en mode `openai`, sans elle `analyzeSource()` renvoie `unavailable` sans appel                                              |
| `OPENAI_MODEL`                 | Serveur     | 5                                                          | Modèle économique (défaut `gpt-5-mini`)                                                                                                              |
| `OPENAI_BASE_URL`              | Serveur     | 5                                                          | Point d'entrée compatible OpenAI (optionnel, proxy/passerelle)                                                                                       |
| `OPENAI_MONTHLY_BUDGET_USD`    | Serveur     | 5                                                          | Plafond mensuel en USD (défaut 25) ; aucun appel au-delà                                                                                             |
| `OPENAI_TIMEOUT_MS`            | Serveur     | 5                                                          | Timeout par appel en millisecondes (défaut 60 000, max 120 000)                                                                                      |
| `OPENAI_MAX_OUTPUT_TOKENS`     | Serveur     | 5                                                          | Plafond de tokens de sortie par appel (défaut 6 000, max 20 000)                                                                                     |
| `OPENAI_MAX_ATTEMPTS`          | Serveur     | 5                                                          | Tentatives maximales en cas de sortie invalide (défaut 2, max 3)                                                                                     |
| `OPENAI_INPUT_PRICE_PER_MTOK`  | Serveur     | 5                                                          | Tarif indicatif d'entrée en USD par million de tokens (défaut 0,25) — à aligner sur le modèle                                                        |
| `OPENAI_OUTPUT_PRICE_PER_MTOK` | Serveur     | 5                                                          | Tarif indicatif de sortie en USD par million de tokens (défaut 2) — à aligner sur le modèle                                                          |
| `OLLAMA_BASE_URL`              | Serveur     | 5                                                          | URL du serveur Ollama local (défaut `http://127.0.0.1:11434`, API native `/api/chat`)                                                                |
| `OLLAMA_MODEL`                 | Serveur     | 5                                                          | Modèle Ollama installé localement (défaut `qwen3:8b`)                                                                                                |
| `AUTOMATION_WEBHOOK_SECRET`    | **Serveur** | 6 (**active** pour les webhooks)                           | Secret HMAC partagé avec n8n (`openssl rand -hex 32`) ; sans lui les webhooks `/api/v1/automation/*` répondent `503`                                 |
| `STRIPE_SECRET_KEY`            | **Serveur** | 9                                                          | Clé secrète Stripe                                                                                                                                   |
| `STRIPE_WEBHOOK_SECRET`        | **Serveur** | 9                                                          | Secret de signature du webhook Stripe                                                                                                                |
| `RESEND_API_KEY`               | **Serveur** | 9                                                          | Clé d'envoi Resend                                                                                                                                   |
| `EMAIL_FROM`                   | **Serveur** | 9                                                          | Expéditeur des e-mails                                                                                                                               |
| `STRIPE_PRO_PRODUCT_ID`        | Serveur     | 9                                                          | Produit « Pro » (`prod_…`) dont les prix actifs sont affichés                                                                                        |

Règles : ne jamais committer `.env.local` ; ne jamais préfixer un secret par `NEXT_PUBLIC_` ; saisir les valeurs de production directement dans Vercel.

- **Mêmes réglages à la construction et à l'exécution** : les pages préparées dépendent des services branchés. Après tout changement de variable, redéployer ; sinon, le navigateur signale des écarts d'affichage (erreur React 418).
- Sans `DATABASE_URL` ou `AUTH_SECRET`, le site démarre mais annonce que les contenus et les comptes sont indisponibles.
- `AUTOMATION_WEBHOOK_SECRET` est partagé entre l'application (`.env.local`, puis Vercel en Phase 12) et n8n. Il doit être identique des deux côtés et ne jamais être versionné ; en son absence, les webhooks répondent `503 service_unavailable`. Détail des variables et du calcul de signature : [`automation/n8n/README.md`](automation/n8n/README.md).
- `OPENAI_API_KEY` n'est lue que par `src/lib/ai/client.ts` (`server-only`) ; `npm run verify:ai` n'en a pas besoin (mocks uniquement). Avant la première activation réelle, aligner `OPENAI_INPUT_PRICE_PER_MTOK` et `OPENAI_OUTPUT_PRICE_PER_MTOK` sur la grille tarifaire du modèle choisi.
- **Mode Ollama local (gratuit)** : installer Ollama, télécharger un modèle (`ollama pull qwen3:8b`), puis renseigner `AI_PROVIDER=ollama`, `OLLAMA_MODEL=qwen3:8b` et éventuellement `OLLAMA_BASE_URL` dans `.env.local`. Aucune clé OpenAI n'est requise ; les tarifs sont forcés à `0`. Le serveur Ollama doit rester accessible uniquement en local (ne pas exposer le port 11434 publiquement).
- `NEXT_PUBLIC_APP_URL` est lue à la compilation pour `public` : après modification, reconstruire (`npm run build`) ou relancer `npm run dev`. En HTTPS, les cookies de session deviennent automatiquement `Secure`.

---

## 4. Base de données et services

### 4.1 Installer la base sur son poste

```bash
npm run db:setup -- --port 5433     # port de votre PostgreSQL, 5432 par défaut
```

La commande demande le mot de passe administrateur de PostgreSQL, sans l'afficher ni le garder. Elle crée la base `cyberbrief`, le compte `cyberbrief_app`, applique les migrations et écrit `DATABASE_URL` et `AUTH_SECRET` dans `.env.local`.

### 4.2 Installer la base en ligne

Créer une base vide chez l'hébergeur, PostgreSQL 15 ou plus, puis :

```bash
npm run db:setup -- --online
```

- Coller l'adresse administrateur **directe**, sans « pooler » : les migrations ont besoin d'une session complète.
- Le compte fourni doit pouvoir créer des rôles (`createrole`) et posséder la base. Aucun droit d'administration du serveur n'est nécessaire.
- Le chiffrement et l'identité du serveur sont toujours vérifiés (`sslmode=verify-full`). Un hébergeur dont le certificat n'est pas reconnu est refusé.
- Les réglages du site sont écrits dans `.env.en-ligne`, ignoré par Git. Les copier dans Vercel, puis supprimer ce fichier.
- Un seul site par serveur PostgreSQL : les rôles `anon`, `authenticated`, `service_role` et `cyberbrief_auth` sont communs à tout le serveur.

### 4.3 Appliquer une nouvelle migration

Relancer la même commande : seules les migrations manquantes sont appliquées, chacune en entier ou pas du tout. Le mot de passe du site ne change pas. Le faire **avant** de déployer le code qui en a besoin, après une sauvegarde.

### 4.4 Remplacer le mot de passe du site

```bash
npm run db:setup -- --online --new-password
```

Copier aussitôt la nouvelle adresse dans Vercel et redéployer : l'ancienne ne fonctionne plus. Sur son poste, la même commande sans `--online`.

### 4.5 Vérifier la base

`verify:postgres`, `verify:connection`, `verify:accounts` et `verify:queries` créent leurs propres bases temporaires sur un serveur **local**, puis les suppriment ([`DATABASE.md`](DATABASE.md) § 7). Ils ne touchent jamais la vraie base.

### 4.6 Vérifier les comptes

1. Ouvrir `/fr/inscription` et créer un compte. Sans Resend, en développement, le lien de confirmation s'affiche dans le terminal.
2. Ouvrir le lien : le tableau de bord s'affiche. Se déconnecter, puis se reconnecter.
3. Tester `/fr/mot-de-passe-oublie`, choisir un nouveau mot de passe et vérifier que l'ancien est refusé.

### 4.7 Nommer le premier administrateur

Aucun compte n'est administrateur par défaut. Créer d'abord le compte sur le site, puis exécuter cette requête avec le compte administrateur de la base (console SQL de l'hébergeur, ou `psql` sur son poste), avec l'adresse de ce compte :

```sql
update public.user_roles
set role = 'admin'
where user_id = (select id from auth.users where email = 'adresse@exemple.fr')
returning user_id, role;
```

La requête doit retourner une ligne. L'administration est ensuite accessible depuis le tableau de bord. Pour retirer le rôle, exécuter la même requête avec `'free'` : l'accès est coupé dès l'action suivante.

### 4.8 Suspendre un compte

```sql
update auth.users set banned_until = '2030-01-01' where email = 'adresse@exemple.fr';
```

Ses sessions se ferment aussitôt. Pour le rétablir, remettre `banned_until` à `null`.

### 4.10 Abonnements Stripe (Phase 9)

Dans Stripe, d'abord en **mode test** :

1. **Catalogue de produits** : créer le produit « Pro » avec un prix récurrent au mois et, si souhaité, un autre à l'an. Copier l'identifiant du produit (`prod_…`) dans `STRIPE_PRO_PRODUCT_ID`.
2. **Développeurs > Clés API** : copier la clé secrète dans `STRIPE_SECRET_KEY`.
3. **Paramètres > Facturation > Portail client** : autoriser le changement de carte, les factures et l'annulation **en fin de période**, puis enregistrer. Sans cet enregistrement, l'espace client ne s'ouvre pas.
4. **Développeurs > Webhooks** : ajouter `https://<domaine>/api/v1/stripe/webhook` avec les événements `checkout.session.completed` et `customer.subscription.*` (`created`, `updated`, `deleted`, `paused`, `resumed`). Copier le secret de signature dans `STRIPE_WEBHOOK_SECRET`.

En local, Stripe ne peut pas joindre `localhost`. La [CLI Stripe](https://docs.stripe.com/stripe-cli) relaie les messages et affiche le secret à utiliser :

```bash
stripe listen --forward-to localhost:3000/api/v1/stripe/webhook
```

Essai : s'abonner avec la carte de test `4242 4242 4242 4242`, vérifier l'accès Pro, annuler depuis « Gérer mon abonnement », puis vérifier la date de fin affichée dans les réglages.

- Tant qu'une des trois valeurs manque, le site annonce que l'abonnement n'est pas ouvert.
- Un prix modifié dans Stripe apparaît sur le site en quelques minutes.
- **Passage au réel** : refaire les quatre étapes hors du mode test. Les clients de test sont recréés au premier paiement ; un accès Pro obtenu en test est à retirer dans l'administration.
- **Avant d'encaisser** : conditions de vente, mentions légales, politique de confidentialité et TVA doivent être prêtes.

### 4.11 E-mails d'alerte (Phase 9)

Resend envoie aussi les e-mails de compte (confirmation, mot de passe oublié) : sans lui, l'inscription est fermée en production.

1. **Nom de domaine** : il en faut un à soi. Sans domaine vérifié, Resend n'écrit qu'à l'adresse de son propre compte.
2. **Resend > Domains** : ajouter le domaine et copier les enregistrements DNS demandés chez son hébergeur. Laisser le suivi des ouvertures et des clics désactivé.
3. **Resend > API Keys** : créer une clé limitée à l'envoi, dans `RESEND_API_KEY`.
4. `EMAIL_FROM` : l'expéditeur, par exemple `CyberBrief AI <alertes@votre-domaine.fr>`.
5. **n8n** : importer `automation/n8n/cyberbrief-alert-emails.json`, l'exécuter une fois, puis l'activer.

Essai : choisir « Dès la publication » dans **Alertes**, publier un article qui correspond, puis exécuter le workflow. Tester aussi le lien de désinscription.

- `NEXT_PUBLIC_APP_URL` doit être l'adresse publique du site : les liens des e-mails en dépendent.
- Si n8n est arrêté, les e-mails attendent son retour, 14 jours au plus.
- Offre gratuite de Resend : 100 e-mails par jour et 3 000 par mois. Au-delà, le reste part aux passages suivants ; **Administration > Suivi > Journaux n8n** l'indique.
- Une adresse refusée n'est pas réessayée pour les mêmes articles ; ils restent visibles sur le site.

### 4.12 Newsletter (Phase 9)

Rien d'autre à régler si le § 4.11 est fait : le même workflow n8n envoie la newsletter.

- **Jeudi 8 h**, heure de Paris : le numéro part au premier passage du workflow. Il faut avoir confirmé avant pour le recevoir.
- `NEWSLETTER_DAILY_LIMIT` (facultatif, 70) : envois au plus par 24 heures. Avec l'offre gratuite de Resend (100 par jour), un numéro met donc plusieurs jours au-delà de 70 abonnés, et n'atteint pas tout le monde au-delà d'environ 490. Avec une offre payante, l'augmenter.
- Le formulaire n'apparaît en pied de page que si Resend est configuré **au moment du build** : redéployer après avoir ajouté les clés.
- Suivi : **Administration > Suivi** montre les abonnés et l'avancement du dernier numéro.

Essai : s'inscrire en bas de page, confirmer depuis l'e-mail, puis vérifier la réception le jeudi suivant et le lien de désinscription.

### 4.13 Notifications sur l'appareil (Phase 10)

1. Créer une paire de clés, gratuite et sans compte, avec `npx web-push generate-vapid-keys`.
2. Les ajouter dans `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY`, puis redéployer. `NEXT_PUBLIC_APP_URL` doit être en `https://`. Garder ces clés : en changer oblige chaque lecteur à réactiver ses appareils.
3. Le workflow n8n des e-mails d'alerte (§ 4.11) envoie aussi les notifications, même sans Resend. Il doit être importé et actif.

Essai sur un vrai téléphone : activer dans **Alertes** (sur iPhone, installer d'abord le site), publier un article correspondant à une alerte, attendre 15 minutes au plus, toucher la notification, puis se déconnecter et vérifier que plus rien n'arrive. **Administration > Suivi** montre les envois, sous `cyberbrief-push`.

Limites : sur ordinateur, le navigateur doit en général être ouvert. Si un navigateur renouvelle de lui-même son abonnement, le lecteur doit réactiver l'appareil dans **Alertes**.

### 4.14 Limitation des abus (Phase 11)

Rien à régler sur Vercel. Ailleurs, le serveur placé devant le site doit remplacer `X-Forwarded-For` par l'adresse réelle du visiteur, sinon chacun peut se donner une fausse adresse.

Si les journaux montrent `[rate-limit] counter unavailable`, la base ne répond pas : le site fonctionne mais ne limite plus rien.

Essai : se tromper 11 fois de mot de passe avec un compte de test ; le dernier essai affiche « Trop de tentatives ». Attendre 15 minutes pour se reconnecter depuis la même adresse.

Pour débloquer tout le monde aussitôt : `delete from public.rate_limits;` avec le compte administrateur de la base.

---

## 5. Développement local

```bash
npm install
copy .env.example .env.local     # Windows — cp sous macOS / Linux
npm run db:setup -- --port 5433  # base PostgreSQL locale, voir § 4.1
npm run dev
```

- Application : http://localhost:3000 (redirige vers `/fr` ou `/en`).
- Santé : http://localhost:3000/api/v1/health (`version` attendue : `0.6.0`).
- Vérification complète avant commit : `npm run check` (lint + typecheck + build).

> Ne pas pointer le développement local vers la base de production.

---

## 6. Intégration continue et Vercel (Phase 12)

1. Pousser `main` sur GitHub.
2. Importer le dépôt dans Vercel (framework détecté : Next.js ; commande de build : `npm run build`).
3. `npm run build` vérifie d'abord la configuration de production (`scripts/check-deployment.mjs`) ; hors de Vercel, lancer la construction avec `CHECK_DEPLOYMENT=1`. Renseigner les variables d'environnement par environnement (Preview / Production) dans Vercel ; `NEXT_PUBLIC_APP_URL` doit être l'URL HTTPS publique pour que les cookies soient `Secure` et que les callbacks d'authentification soient corrects.
4. Installer la base en ligne (§ 4.2) et configurer Resend (§ 4.11) avant le premier déploiement.
5. Protéger la branche `main` : PR obligatoire, `npm run check` vert.
6. Vérifier après déploiement :
   - `GET /` → redirection vers `/fr` ou `/en` ;
   - `GET /api/v1/health` → `200` avec `status: "ok"` et la version attendue ;
   - en-têtes de sécurité présents (dont HSTS) ;
   - cookie de session `Secure` + `HttpOnly` après connexion, parcours d'inscription et de réinitialisation fonctionnels ;
   - installation du site depuis un iPhone et un téléphone Android, puis page de secours en mode avion ;
   - aucune erreur dans les journaux Vercel.

### Vérifications avant mise en production

- [ ] `npm run db:setup -- --online` répond « La base était déjà à jour ».
- [ ] Contrôles GitHub verts sur le commit déployé (onglet Actions).
- [ ] Variables d'environnement de production complètes, aucune clé de test.
- [ ] `NEXT_PUBLIC_APP_URL` en HTTPS, sur le bon domaine.
- [ ] Resend configuré et testé (confirmation d'inscription, mot de passe oublié).
- [ ] `AUTOMATION_WEBHOOK_SECRET` identique côté application et n8n, workflow n8n importé et testé sur un élément (sans publication automatique).
- [ ] CSP présente dans les en-têtes, et aucune erreur « Content Security Policy » dans la console sous Chrome, Firefox et Safari, paiement compris.
- [ ] Sauvegardes vérifiées par un test de restauration.
- [ ] Supervision de `/api/v1/health` en place.

---

## 7. n8n (Phase 6)

- **Local** : conteneur Docker avec volume persistant ; les identifiants Gmail / OpenAI restent dans le gestionnaire de credentials n8n, jamais dans le dépôt. Le workflow versionné [`automation/n8n/cyberbrief-rss-to-ingest.json`](automation/n8n/cyberbrief-rss-to-ingest.json) (livré inactif) s'importe via **Workflows → Import from File**.
- **Production** : VPS dédié (Docker + HTTPS + sauvegarde des volumes), ou n8n Cloud si le coût est validé. Renseigner `AUTOMATION_WEBHOOK_SECRET` (identique à l'application), `CYBERBRIEF_APP_URL` et `CYBERBRIEF_SOURCE_SLUG` dans l'environnement n8n ; autoriser le module `crypto` et l'accès `$env` du nœud Code (`NODE_FUNCTION_ALLOW_BUILTIN=crypto`, `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`) uniquement sur une instance maîtrisée. Sur Docker Linux, ajouter `host.docker.internal:host-gateway` si n8n doit joindre l'application locale via `host.docker.internal`.
- **Source** : créer au moins une source active (`sources.is_active = true`) avant le premier test ; exemple SQL pour CERT-FR dans [`automation/n8n/README.md`](automation/n8n/README.md). Aucune source n'est préchargée par les migrations.
- **Webhooks** : les workflows appellent `https://<domaine>/api/v1/automation/ingest` et `/logs` avec les en-têtes `X-CyberBrief-Timestamp` et `X-CyberBrief-Signature` (HMAC SHA-256 de `${timestamp}.${corps brut}`). Le détail du contrat, les codes de réponse et un exemple de calcul de signature figurent dans [`automation/n8n/README.md`](automation/n8n/README.md).
- **Vérification** : `npm run verify:automation` (103 contrôles, mocks uniquement). Le workflow n'a pas encore été exécuté dans un n8n réel.

---

## 8. Sauvegardes et restauration

- Activer les sauvegardes automatiques de l'hébergeur de la base.
- Export manuel : `pg_dump --format=custom --file=cyberbrief.dump "<adresse administrateur>"`, à garder hors du dépôt. Restauration : installer une base neuve (§ 4.2) pour créer les rôles, puis `pg_restore --clean --if-exists --no-owner`.
- Test de restauration obligatoire avant la mise en production, puis périodiquement.
- Ne jamais stocker de sauvegarde contenant des données personnelles dans un dépôt Git.

---

## 9. Dépannage

| Symptôme                                              | Cause probable                                                                             | Solution                                                                                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev` : port 3000 occupé                      | Autre processus sur le port                                                                | `npm run dev -- -p 3001` (et adapter `NEXT_PUBLIC_APP_URL`)                                                                            |
| `[env:client] Variables d'environnement invalides`    | `NEXT_PUBLIC_APP_URL` mal formée dans `.env.local`                                         | Corriger l'URL (ex. `http://localhost:3000`), redémarrer                                                                               |
| Contenus et comptes « indisponibles »                 | `DATABASE_URL` ou `AUTH_SECRET` absente, ou base arrêtée                                   | Lancer `npm run db:setup`, vérifier que PostgreSQL tourne, redémarrer                                                                  |
| Lien d'e-mail vers une mauvaise adresse               | `NEXT_PUBLIC_APP_URL` incorrecte                                                           | La corriger, reconstruire et redémarrer                                                                                                |
| Erreur React 418 dans la console                      | Réglages différents entre la construction et l'exécution                                   | Reconstruire ou redéployer                                                                                                             |
| Lien de confirmation → `?etat=lien-invalide`          | Lien expiré (24 heures) ou incomplet                                                       | Se connecter : un nouveau lien est envoyé                                                                                              |
| `db:setup` : « existe déjà avec d'autres droits »     | Un autre projet de ce serveur utilise les mêmes noms de rôles                              | Utiliser un autre serveur PostgreSQL                                                                                                   |
| `next/root-params` introuvable ou types manquants     | Types de routes non générés                                                                | `npm run typecheck` (exécute `next typegen`) puis redémarrer                                                                           |
| Build échoue sur le téléchargement des polices Google | Réseau restreint                                                                           | Autoriser `fonts.googleapis.com` / `fonts.gstatic.com` ou passer à `next/font/local`                                                   |
| Erreur « `dynamic` / `revalidate` not supported »     | Option incompatible avec `cacheComponents`                                                 | Retirer l'export ; utiliser `use cache` + `cacheLife`/`cacheTag` ou `await connection()`                                               |
| Boucle de redirection sur `/`                         | Proxy non chargé ou mauvais emplacement                                                    | Vérifier que le fichier est bien `src/proxy.ts` et que le serveur a été redémarré                                                      |
| 404 sur une langue                                    | Langue non supportée                                                                       | Ajouter la langue dans `src/lib/i18n/config.ts` et `messages/<code>.json`                                                              |
| Erreur `server-only` à l'import d'un module serveur   | Module importé depuis un Client Component                                                  | Déplacer l'appel dans un Server Component, une Server Action ou une Route Handler                                                      |
| Webhook `401 unauthorized`                            | Signature ou horodatage invalide/expiré, ou `AUTOMATION_WEBHOOK_SECRET` différent côté n8n | Vérifier que le secret est identique des deux côtés, signer exactement le corps brut envoyé, synchroniser l'horloge (tolérance ±300 s) |
| Webhook `413 payload_too_large`                       | Corps supérieur à 128 Ko (ingestion) ou 32 Ko (journaux)                                   | Transmettre un extrait court (`excerpt`/`content` bornés), pas un message intégral                                                     |
| Webhook `400 validation_error` (source ou URL)        | `sourceSlug` inconnu/inactif, ou URL refusée par l'anti-SSRF                               | Créer une source active (exemple SQL dans `automation/n8n/README.md`) et n'envoyer que des URL HTTPS publiques                         |
| Webhook `503 service_unavailable`                     | `AUTOMATION_WEBHOOK_SECRET` absent, base injoignable ou fournisseur IA non configuré       | Renseigner le secret / la configuration IA (OpenAI ou Ollama) puis rejouer l'élément en échec                                          |

---

## 10. Commandes utiles

```bash
npm run check                       # lint + typecheck + build
npm run verify:db                   # matrice base + RLS (263 contrôles) sur la base cible de dev/staging
npm run verify:ai                   # couche IA avec mocks (151 contrôles)
npm run verify:automation           # automatisation n8n avec mocks (103 contrôles)
npm run verify:admin                # administration avec mocks (75 contrôles)
npm run verify:account              # espace personnel avec mocks (42 contrôles)
npm run verify:billing              # abonnements avec mocks (42 contrôles)
npm run verify:emails               # e-mails et newsletter avec mocks (39 contrôles)
npm run verify:pwa                  # site installable (20 contrôles)
npm run start -- -p 3100            # tester le build localement sur un autre port
npm run db:setup                    # installer ou mettre à jour la base locale
npm run db:setup -- --online        # la base en ligne
npx vercel                          # déploiement preview (Phase 12, après liaison du projet)
npx vercel --prod                   # déploiement production (Phase 12)
```
