# Déploiement — CyberBrief AI

> **Pour mettre le site en ligne, suivre [`docs/MISE-EN-LIGNE.md`](docs/MISE-EN-LIGNE.md), dans l'ordre.** Ce document-ci détaille chaque service.

> **Statut : aucun déploiement public n'a encore été réalisé (Phase 12).** Les Phases 3 à 6 utilisent un **projet Supabase hébergé** comme base de données et service d'authentification, avec l'application exécutée localement (développement et build de production local). La couche IA (Phase 5) et l'automatisation n8n (Phase 6) sont vérifiées avec des mocks ; aucune clé OpenAI payante n'est nécessaire pour le build et aucun workflow n8n réel n'a encore été exécuté. Le déploiement public (GitHub → Vercel + Supabase + n8n) reste prévu en Phase 12, après validation des phases fonctionnelles.

---

## 1. Environnements

| Environnement | Usage         | Hébergement                                       | Données                                               |
| ------------- | ------------- | ------------------------------------------------- | ----------------------------------------------------- |
| Local         | Développement | `npm run dev` + **projet Supabase hébergé** (dev) | Base de développement, sans données réelles sensibles |
| Preview       | Revue de PR   | Vercel Preview (Phase 12)                         | Projet Supabase de dev/staging                        |
| Production    | Public        | Vercel Pro (usage commercial, Phase 12)           | Projet Supabase de production                         |

> **Choix actuel** : le stack Docker local n'est pas utilisé ; le développement s'appuie directement sur le projet Supabase hébergé. La CLI Supabase locale reste une option pour un développement hors ligne.

---

## 2. Comptes et services externes

| Service             | Nécessaire à | Plan recommandé                                          | Coût indicatif                     |
| ------------------- | ------------ | -------------------------------------------------------- | ---------------------------------- |
| GitHub              | Toutes       | Free                                                     | 0 $                                |
| Supabase            | Phase 3      | Free (dev), Pro (production)                             | 0 $ puis ~25 $/mois                |
| SMTP (e-mails auth) | Phase 3      | Fournisseur transactionnel (Resend, Brevo, Postmark…)    | Offre gratuite ou quelques $/mois  |
| OpenAI              | Phase 5      | Pay-as-you-go avec plafond mensuel                       | Variable, plafonné (ex. 25 $/mois) |
| Vercel              | Phase 12     | Hobby (dev), Pro (production commerciale)                | 0 $ puis ~20 $/mois                |
| n8n                 | Phase 6      | Auto-hébergé Docker (local, puis VPS)                    | 0 $ puis ~5–6 $/mois               |
| Gmail               | Phase 6      | Compte Google dédié + mot de passe d'application / OAuth | 0 $                                |
| Stripe              | Phase 9      | Standard                                                 | Commission par transaction         |
| Nom de domaine      | Phase 12     | —                                                        | ~12 $/an                           |

Budget de croisière réaliste au lancement : ~50–60 $/mois + consommation IA plafonnée. **Aucune dépense payante ne doit être engagée sans validation préalable.**

---

## 3. Variables d'environnement

Voir [`.env.example`](.env.example). Récapitulatif :

| Variable                               | Portée      | Phase d'activation                                         | Description                                                                                                                                          |
| -------------------------------------- | ----------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL`                  | Publique    | 1 (défaut : `http://localhost:3000`)                       | URL canonique sans slash final ; sert aussi aux URL de callback d'authentification et à l'attribut `Secure` des cookies (HTTPS requis en production) |
| `NEXT_PUBLIC_SUPABASE_URL`             | Publique    | 3 (**active**)                                             | URL du projet Supabase                                                                                                                               |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publique    | 3 (**active**)                                             | Clé publishable (`sb_publishable_…`, ex-ANON_KEY)                                                                                                    |
| `SUPABASE_SECRET_KEY`                  | **Serveur** | 3 (**active**)                                             | Clé secrète (`sb_secret_…`, ex-SERVICE_ROLE_KEY), contourne la RLS ; scripts et client admin `server-only`                                           |
| `AI_PROVIDER`                          | Serveur     | 5                                                          | Fournisseur IA : `openai` (défaut, payant) ou `ollama` (local, gratuit)                                                                              |
| `OPENAI_API_KEY`                       | **Serveur** | 5 (optionnelle tant que la couche IA n'est pas déclenchée) | Clé API OpenAI ; requise en mode `openai`, sans elle `analyzeSource()` renvoie `unavailable` sans appel                                              |
| `OPENAI_MODEL`                         | Serveur     | 5                                                          | Modèle économique (défaut `gpt-5-mini`)                                                                                                              |
| `OPENAI_BASE_URL`                      | Serveur     | 5                                                          | Point d'entrée compatible OpenAI (optionnel, proxy/passerelle)                                                                                       |
| `OPENAI_MONTHLY_BUDGET_USD`            | Serveur     | 5                                                          | Plafond mensuel en USD (défaut 25) ; aucun appel au-delà                                                                                             |
| `OPENAI_TIMEOUT_MS`                    | Serveur     | 5                                                          | Timeout par appel en millisecondes (défaut 60 000, max 120 000)                                                                                      |
| `OPENAI_MAX_OUTPUT_TOKENS`             | Serveur     | 5                                                          | Plafond de tokens de sortie par appel (défaut 6 000, max 20 000)                                                                                     |
| `OPENAI_MAX_ATTEMPTS`                  | Serveur     | 5                                                          | Tentatives maximales en cas de sortie invalide (défaut 2, max 3)                                                                                     |
| `OPENAI_INPUT_PRICE_PER_MTOK`          | Serveur     | 5                                                          | Tarif indicatif d'entrée en USD par million de tokens (défaut 0,25) — à aligner sur le modèle                                                        |
| `OPENAI_OUTPUT_PRICE_PER_MTOK`         | Serveur     | 5                                                          | Tarif indicatif de sortie en USD par million de tokens (défaut 2) — à aligner sur le modèle                                                          |
| `OLLAMA_BASE_URL`                      | Serveur     | 5                                                          | URL du serveur Ollama local (défaut `http://127.0.0.1:11434`, API native `/api/chat`)                                                                |
| `OLLAMA_MODEL`                         | Serveur     | 5                                                          | Modèle Ollama installé localement (défaut `qwen3:8b`)                                                                                                |
| `AUTOMATION_WEBHOOK_SECRET`            | **Serveur** | 6 (**active** pour les webhooks)                           | Secret HMAC partagé avec n8n (`openssl rand -hex 32`) ; sans lui les webhooks `/api/v1/automation/*` répondent `503`                                 |
| `STRIPE_SECRET_KEY`                    | **Serveur** | 9                                                          | Clé secrète Stripe                                                                                                                                   |
| `STRIPE_WEBHOOK_SECRET`                | **Serveur** | 9                                                          | Secret de signature du webhook Stripe                                                                                                                |
| `RESEND_API_KEY`                       | **Serveur** | 9                                                          | Clé d'envoi Resend                                                                                                                                   |
| `EMAIL_FROM`                           | **Serveur** | 9                                                          | Expéditeur des e-mails                                                                                                                               |
| `STRIPE_PRO_PRODUCT_ID`                | Serveur     | 9                                                          | Produit « Pro » (`prod_…`) dont les prix actifs sont affichés                                                                                        |

Règles : ne jamais committer `.env.local` ; ne jamais préfixer un secret par `NEXT_PUBLIC_` ; saisir les valeurs de production directement dans Vercel / Supabase.

- **Authentification des utilisateurs** : seules `NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` sont nécessaires au parcours utilisateur. Sans elles, l'application démarre mais les formulaires d'authentification sont désactivés avec un message d'indisponibilité.
- `SUPABASE_SECRET_KEY` n'est **pas** utilisée par le parcours utilisateur ; elle sert à `npm run verify:db`, aux scripts d'administration, au dépôt de la couche IA (`src/server/ai/repository.ts`), au dépôt de l'automatisation (`src/server/automation/repository.ts`) et aux futurs webhooks.
- `AUTOMATION_WEBHOOK_SECRET` est partagé entre l'application (`.env.local`, puis Vercel en Phase 12) et n8n. Il doit être identique des deux côtés et ne jamais être versionné ; en son absence, les webhooks répondent `503 service_unavailable`. Détail des variables et du calcul de signature : [`automation/n8n/README.md`](automation/n8n/README.md).
- `OPENAI_API_KEY` n'est lue que par `src/lib/ai/client.ts` (`server-only`) ; `npm run verify:ai` n'en a pas besoin (mocks uniquement). Avant la première activation réelle, aligner `OPENAI_INPUT_PRICE_PER_MTOK` et `OPENAI_OUTPUT_PRICE_PER_MTOK` sur la grille tarifaire du modèle choisi.
- **Mode Ollama local (gratuit)** : installer Ollama, télécharger un modèle (`ollama pull qwen3:8b`), puis renseigner `AI_PROVIDER=ollama`, `OLLAMA_MODEL=qwen3:8b` et éventuellement `OLLAMA_BASE_URL` dans `.env.local`. Aucune clé OpenAI n'est requise ; les tarifs sont forcés à `0`. Le serveur Ollama doit rester accessible uniquement en local (ne pas exposer le port 11434 publiquement).
- `NEXT_PUBLIC_APP_URL` est lue à la compilation pour `public` : après modification, reconstruire (`npm run build`) ou relancer `npm run dev`. En HTTPS, les cookies de session deviennent automatiquement `Secure`.

---

## 4. Supabase hébergé (Phase 3)

### 4.1 Projet actuel

- **Project ref** : `csysfohgadnegoweagjx` — URL : `https://csysfohgadnegoweagjx.supabase.co`.
- Le schéma a été appliqué via le **Dashboard Supabase > SQL Editor** : les 4 migrations de `supabase/migrations/` ont été concaténées puis exécutées dans l'ordre :
  1. `20261216233000_phase3_foundation.sql` (types, fonction `set_updated_at()`),
  2. `20261216233100_phase3_schema.sql` (23 tables, contraintes, index, triggers, RLS activée, fonctions `is_admin()`, `has_role()`, `handle_new_user()`, `record_article_view()`),
  3. `20261216233200_phase3_reference_data.sql` (langues `fr`/`en`, 12 catégories et 24 traductions),
  4. `20261216233300_phase3_rls_policies_and_grants.sql` (politiques RLS et privilèges explicites).

> Ne jamais modifier une migration déjà appliquée : toute évolution passe par une nouvelle migration versionnée.

### 4.2 Appliquer une future migration

```bash
# Option A — CLI Supabase (recommandé)
npx supabase login
npx supabase link --project-ref csysfohgadnegoweagjx
npx supabase db push          # applique les migrations non encore appliquées

# Option B — Dashboard > SQL Editor : coller uniquement la nouvelle migration
```

> `supabase db reset` est réservé au développement local (Docker) : ne jamais l'exécuter sur le projet hébergé. Ne jamais désactiver la RLS.

### 4.3 Authentification : URL Configuration (obligatoire pour les liens e-mail)

Dans **Dashboard Supabase > Authentication > URL Configuration** :

| Réglage       | Développement              | Production (Phase 12)  |
| ------------- | -------------------------- | ---------------------- |
| Site URL      | `http://localhost:3000`    | `https://<domaine>`    |
| Redirect URLs | `http://localhost:3000/**` | `https://<domaine>/**` |

L'application construit ses URL de retour sous la forme `${NEXT_PUBLIC_APP_URL}/{locale}/auth/callback?next=…`. **Tant que `http://localhost:3000/**` n'est pas dans la liste blanche, Supabase remplace l'URL de retour par la Site URL** et les liens de confirmation/récupération n'atteignent pas le callback. Le Site URL doit correspondre à l'origine servie (adapter aussi `NEXT_PUBLIC_APP_URL` si le port change).

### 4.4 E-mails : SMTP personnalisé (obligatoire pour l'envoi réel)

Le service d'e-mail intégré de Supabase impose un quota très bas et renvoie `429 over_email_send_rate_limit` ; certaines adresses de test comme `@example.com` sont refusées (`400 email_address_invalid`). Pour un fonctionnement réel de l'inscription et du mot de passe oublié :

1. Dans **Authentication > Emails / SMTP Settings**, activer un **SMTP personnalisé** (hôte, port, utilisateur, mot de passe, expéditeur vérifié chez le fournisseur) — ou configurer un fournisseur d'e-mail autorisé dans Supabase.
2. Vérifier les modèles d'e-mails (confirmation d'inscription, récupération de mot de passe) et que le domaine d'envoi est authentifié (SPF/DKIM).
3. Régler **Authentication > Providers > Email** : confirmation d'e-mail activée (comportement par défaut du projet : `mailer_autoconfirm: false`).

### 4.5 Vérifier la base et la RLS

```bash
npm run verify:db
```

`scripts/verify-database.mjs` lit `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` et `SUPABASE_SECRET_KEY` dans `.env.local` (ou l'environnement), crée ses propres comptes et lignes de test, exécute **263 contrôles** (matrice RLS des 24 tables avec clé publishable, jetons utilisateur réels et clé secrète, contraintes métier, visibilité Premium, `record_article_view()`, CRUD admin), puis supprime tout ce qu'il a créé. **À réserver à un projet de développement / staging**, jamais à une base de production contenant des données réelles.

### 4.6 Vérifier l'authentification manuellement

1. Démarrer `npm run dev` (ou `npm run build && npm start`) avec `NEXT_PUBLIC_APP_URL` correspondant à l'origine servie.
2. Ouvrir `/fr/inscription`, créer un compte : avec SMTP configuré, l'e-mail de confirmation arrive et son lien aboutit à `/{locale}/auth/callback` puis au tableau de bord.
3. Se connecter sur `/fr/connexion`, vérifier la présence du cookie `HttpOnly` et l'accès à `/fr/tableau-de-bord` ; se déconnecter et vérifier la redirection vers la connexion avec la notice de déconnexion.
4. Tester `/fr/mot-de-passe-oublie` puis le lien reçu, définir un nouveau mot de passe et vérifier que l'ancien est refusé.

---

### 4.7 Nommer le premier administrateur

Aucun compte n'est administrateur par défaut. Créer d'abord le compte sur le site, puis exécuter dans **Dashboard > SQL Editor**, avec l'adresse de ce compte :

```sql
update public.user_roles
set role = 'admin'
where user_id = (select id from auth.users where email = 'adresse@exemple.fr')
returning user_id, role;
```

La requête doit retourner une ligne. L'administration est ensuite accessible depuis le tableau de bord. Pour retirer le rôle, exécuter la même requête avec `'free'` : l'accès est coupé dès l'action suivante.

### 4.8 Migrations de la Phase 7

> Première mise en ligne : appliquer toutes les migrations ensemble, comme indiqué dans `docs/MISE-EN-LIGNE.md`. L'ordre ci-dessous ne sert que si un ancien site public tourne déjà.

Deux migrations, dans cet ordre, dans le **SQL Editor** :

1. `20261224160000_phase7_admin_additions.sql`, **avant** de déployer le nouveau code.
2. Déployer le code, avec `SUPABASE_SECRET_KEY` renseignée.
3. `20261224160100_phase7_deep_analysis_lockdown.sql`, **juste après** : elle ferme l'accès direct à l'analyse approfondie.

> `supabase db push` appliquerait les deux d'un coup. L'ancien code ne pourrait alors plus afficher les fiches d'articles jusqu'au déploiement du nouveau.

Vérifier la fermeture avec la clé publique ; la réponse attendue est une erreur `42501` :

```bash
curl "https://<projet>.supabase.co/rest/v1/articles?select=deep_analysis&limit=1" -H "apikey: <clé publique>"
```

### 4.9 Migrations de la Phase 8

Dans le **SQL Editor** :

1. `20261224170000_phase8_personal_data_privacy.sql`, à tout moment : un administrateur ne peut plus lire les favoris, l'historique, les catégories suivies ni les alertes des autres.
2. `20261224180000_phase8_alerts.sql`, **avant** de déployer le nouveau code. Sans elle, un article se publie quand même, mais l'administrateur voit « les alertes n'ont pas été envoyées » et la limite d'alertes n'est pas appliquée.

Des contrôles de `npm run verify:db` échouent tant que les deux ne sont pas appliquées.

### 4.10 Abonnements Stripe (Phase 9)

Appliquer `20261224190000_phase9_subscriptions.sql` dans le **SQL Editor**, **avant** de déployer le code. Puis, dans Stripe, d'abord en **mode test** :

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

Appliquer `20261224200000_phase9_alert_emails.sql` dans le **SQL Editor**, **avant** de déployer le code. Puis :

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

Appliquer `20261224210000_phase9_newsletter.sql` dans le **SQL Editor**, après celle du § 4.11 et **avant** de déployer le code. Rien d'autre à régler si le § 4.11 est fait : le même workflow n8n envoie la newsletter.

- **Jeudi 8 h**, heure de Paris : le numéro part au premier passage du workflow. Il faut avoir confirmé avant pour le recevoir.
- `NEWSLETTER_DAILY_LIMIT` (facultatif, 70) : envois au plus par 24 heures. Avec l'offre gratuite de Resend (100 par jour), un numéro met donc plusieurs jours au-delà de 70 abonnés, et n'atteint pas tout le monde au-delà d'environ 490. Avec une offre payante, l'augmenter.
- Le formulaire n'apparaît en pied de page que si Resend est configuré **au moment du build** : redéployer après avoir ajouté les clés.
- Suivi : **Administration > Suivi** montre les abonnés et l'avancement du dernier numéro.

Essai : s'inscrire en bas de page, confirmer depuis l'e-mail, puis vérifier la réception le jeudi suivant et le lien de désinscription.

### 4.13 Notifications sur l'appareil (Phase 10)

1. Appliquer `20261224220000_phase10_push.sql` dans le **SQL Editor**, après celle du § 4.12 et **avant** de déployer le code.
2. Créer une paire de clés, gratuite et sans compte, avec `npx web-push generate-vapid-keys`.
3. Les ajouter dans `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY`, puis redéployer. `NEXT_PUBLIC_APP_URL` doit être en `https://`. Garder ces clés : en changer oblige chaque lecteur à réactiver ses appareils.
4. Le workflow n8n des e-mails d'alerte (§ 4.11) envoie aussi les notifications, même sans Resend. Il doit être importé et actif.

Essai sur un vrai téléphone : activer dans **Alertes** (sur iPhone, installer d'abord le site), publier un article correspondant à une alerte, attendre 15 minutes au plus, toucher la notification, puis se déconnecter et vérifier que plus rien n'arrive. **Administration > Suivi** montre les envois, sous `cyberbrief-push`.

Limites : sur ordinateur, le navigateur doit en général être ouvert. Si un navigateur renouvelle de lui-même son abonnement, le lecteur doit réactiver l'appareil dans **Alertes**.

### 4.14 Limitation des abus (Phase 11)

1. Appliquer `20261224230000_phase11_rate_limits.sql` dans le **SQL Editor**, après celle du § 4.13 et **avant** de déployer le code. `SUPABASE_SECRET_KEY` est requise. Sans l'une ou l'autre, le site fonctionne mais ne limite rien ; sans la migration, les journaux montrent `[rate-limit] counter unavailable`.
2. Dans Supabase, **Authentication > Rate Limits**, vérifier les limites de connexion et d'inscription : elles sont les seules à s'appliquer aux appels faits sans passer par le site.
3. Au même endroit, activer **IP Address Forwarding**. `SUPABASE_SECRET_KEY` doit commencer par `sb_secret_` : les anciennes clés `service_role` ne sont pas acceptées. Après un changement de cette clé, redéployer aussitôt : une clé révoquée empêche toute connexion.
4. Hors de Vercel, le serveur placé devant le site doit remplacer `X-Forwarded-For` par l'adresse réelle du visiteur.

Essai : se tromper 11 fois de mot de passe avec un compte de test ; le dernier essai affiche « Trop de tentatives ». Attendre 15 minutes pour se reconnecter depuis la même adresse.

Pour l'adresse : se connecter depuis un téléphone en 4G, puis vérifier dans **Authentication > Audit Logs** que l'adresse affichée est celle du téléphone et non celle du serveur.

Pour débloquer tout le monde aussitôt : `delete from public.rate_limits;` dans le **SQL Editor**.

---

## 5. Développement local

```bash
npm install
copy .env.example .env.local     # Windows — cp sous macOS / Linux
# renseigner NEXT_PUBLIC_APP_URL, NEXT_PUBLIC_SUPABASE_URL,
# NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY
npm run dev
```

- Application : http://localhost:3000 (redirige vers `/fr` ou `/en`).
- Santé : http://localhost:3000/api/v1/health (`version` attendue : `0.6.0`).
- Vérification complète avant commit : `npm run check` (lint + typecheck + build).

### Supabase local (optionnel, Docker)

Prérequis : Docker Desktop démarré. Non utilisé pour le développement actuel, mais conservé pour un travail hors ligne.

```bash
npx supabase start         # démarre PostgreSQL, Auth, Storage, Studio
npx supabase db reset      # rejoue les migrations + seed
npx supabase status        # affiche les URL et clés locales à reporter dans .env.local
```

> Ne jamais désactiver la RLS pour faciliter le développement local. Ne pas pointer le développement local vers la base de production.

---

## 6. Intégration continue et Vercel (Phase 12)

1. Pousser `main` sur GitHub.
2. Importer le dépôt dans Vercel (framework détecté : Next.js ; commande de build : `npm run build`).
3. `npm run build` vérifie d'abord la configuration de production (`scripts/check-deployment.mjs`) ; hors de Vercel, lancer la construction avec `CHECK_DEPLOYMENT=1`. Renseigner les variables d'environnement par environnement (Preview / Production) dans Vercel ; `NEXT_PUBLIC_APP_URL` doit être l'URL HTTPS publique pour que les cookies soient `Secure` et que les callbacks d'authentification soient corrects.
4. Mettre à jour **Authentication > URL Configuration** dans Supabase avec le domaine de production et configurer le SMTP.
5. Protéger la branche `main` : PR obligatoire, `npm run check` vert.
6. Vérifier après déploiement :
   - `GET /` → redirection vers `/fr` ou `/en` ;
   - `GET /api/v1/health` → `200` avec `status: "ok"` et la version attendue ;
   - en-têtes de sécurité présents (dont HSTS) ;
   - cookie de session `Secure` + `HttpOnly` après connexion, parcours d'inscription et de réinitialisation fonctionnels ;
   - installation du site depuis un iPhone et un téléphone Android, puis page de secours en mode avion ;
   - aucune erreur dans les journaux Vercel.

### Vérifications avant mise en production

- [ ] Toutes les migrations appliquées sur le projet Supabase de production.
- [ ] **IP Address Forwarding** activé dans Supabase (§ 4.14).
- [ ] Contrôles GitHub verts sur le commit déployé (onglet Actions).
- [ ] RLS activée et `npm run verify:db` exécuté sur un projet de staging (jamais sur la production) : 263/263.
- [ ] Variables d'environnement de production complètes, aucune clé de test.
- [ ] `NEXT_PUBLIC_APP_URL` en HTTPS et Site URL / Redirect URLs Supabase alignés sur le domaine.
- [ ] SMTP personnalisé configuré et testé (confirmation d'inscription, réinitialisation).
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

- Sauvegardes automatiques Supabase (quotidiennes en plan Pro).
- Export logique manuel : `npx supabase db dump -f backup.sql` (à planifier périodiquement et à stocker hors du dépôt).
- Test de restauration obligatoire avant la mise en production, puis périodiquement.
- Ne jamais stocker de sauvegarde contenant des données personnelles dans un dépôt Git.

---

## 9. Dépannage

| Symptôme                                                                   | Cause probable                                                                                | Solution                                                                                                                               |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev` : port 3000 occupé                                           | Autre processus sur le port                                                                   | `npm run dev -- -p 3001` (et adapter `NEXT_PUBLIC_APP_URL` + Redirect URLs Supabase)                                                   |
| `[env:client] Variables d'environnement invalides`                         | `NEXT_PUBLIC_APP_URL` mal formée dans `.env.local`                                            | Corriger l'URL (ex. `http://localhost:3000`), redémarrer                                                                               |
| Formulaires d'authentification désactivés (« service indisponible »)       | `NEXT_PUBLIC_SUPABASE_URL` ou `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` absente                  | Renseigner les deux variables dans `.env.local`, reconstruire/redémarrer                                                               |
| Lien d'e-mail qui aboutit à la page d'accueil ou hors callback             | `http://localhost:3000/**` absent des Redirect URLs Supabase (repli sur la Site URL)          | Configurer **Authentication > URL Configuration** (Site URL + Redirect URLs) — voir § 4.3                                              |
| `429 over_email_send_rate_limit` à l'inscription ou au mot de passe oublié | Service d'e-mail intégré Supabase saturé (quota très bas)                                     | Configurer un **SMTP personnalisé** — voir § 4.4 ; patienter avant de réessayer                                                        |
| `400 email_address_invalid` à l'inscription                                | Domaine d'e-mail refusé par Supabase (ex. `example.com`) ou adresse invalide                  | Utiliser une adresse réelle autorisée ; en test, créer l'utilisateur via l'API admin si besoin                                         |
| Callback → `?etat=lien-invalide`                                           | Lien expiré/déjà utilisé, `type` non autorisé, ou flux initié dans un autre navigateur (PKCE) | Demander un nouveau lien ; vérifier que le lien s'ouvre dans le même navigateur que la demande                                         |
| `AccessTokenRequiredError` avec la CLI Supabase                            | CLI non authentifiée                                                                          | `npx supabase login` puis `npx supabase link --project-ref csysfohgadnegoweagjx`                                                       |
| `next/root-params` introuvable ou types manquants                          | Types de routes non générés                                                                   | `npm run typecheck` (exécute `next typegen`) puis redémarrer                                                                           |
| Build échoue sur le téléchargement des polices Google                      | Réseau restreint                                                                              | Autoriser `fonts.googleapis.com` / `fonts.gstatic.com` ou passer à `next/font/local`                                                   |
| Erreur « `dynamic` / `revalidate` not supported »                          | Option incompatible avec `cacheComponents`                                                    | Retirer l'export ; utiliser `use cache` + `cacheLife`/`cacheTag` ou `await connection()`                                               |
| Boucle de redirection sur `/`                                              | Proxy non chargé ou mauvais emplacement                                                       | Vérifier que le fichier est bien `src/proxy.ts` et que le serveur a été redémarré                                                      |
| Boucle de redirection sur le tableau de bord                               | `NEXT_PUBLIC_SUPABASE_URL` / clé incorrecte ou projet Supabase inaccessible                   | Vérifier les clés dans `.env.local` et l'état du projet Supabase                                                                       |
| 404 sur une langue                                                         | Langue non supportée                                                                          | Ajouter la langue dans `src/lib/i18n/config.ts` et `messages/<code>.json`                                                              |
| Erreur `server-only` à l'import d'un module serveur                        | Module importé depuis un Client Component                                                     | Déplacer l'appel dans un Server Component, une Server Action ou une Route Handler                                                      |
| `supabase start` échoue                                                    | Docker arrêté                                                                                 | Démarrer Docker Desktop puis relancer                                                                                                  |
| Webhook `401 unauthorized`                                                 | Signature ou horodatage invalide/expiré, ou `AUTOMATION_WEBHOOK_SECRET` différent côté n8n    | Vérifier que le secret est identique des deux côtés, signer exactement le corps brut envoyé, synchroniser l'horloge (tolérance ±300 s) |
| Webhook `413 payload_too_large`                                            | Corps supérieur à 128 Ko (ingestion) ou 32 Ko (journaux)                                      | Transmettre un extrait court (`excerpt`/`content` bornés), pas un message intégral                                                     |
| Webhook `400 validation_error` (source ou URL)                             | `sourceSlug` inconnu/inactif, ou URL refusée par l'anti-SSRF                                  | Créer une source active (exemple SQL dans `automation/n8n/README.md`) et n'envoyer que des URL HTTPS publiques                         |
| Webhook `503 service_unavailable`                                          | `AUTOMATION_WEBHOOK_SECRET` absent, Supabase injoignable ou fournisseur IA non configuré      | Renseigner le secret / la configuration IA (OpenAI ou Ollama) puis rejouer l'élément en échec                                          |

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
npx supabase login                  # authentifier la CLI
npx supabase link --project-ref csysfohgadnegoweagjx
npx supabase db push                # appliquer les migrations au projet distant lié
npx supabase db dump -f backup.sql  # export logique manuel (hors dépôt)
npx vercel                          # déploiement preview (Phase 12, après liaison du projet)
npx vercel --prod                   # déploiement production (Phase 12)
```
