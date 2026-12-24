# Base de données — CyberBrief AI

> **Statut : Phase 3 livrée.** Le schéma est **appliqué et vérifié sur le projet Supabase hébergé** (`csysfohgadnegoweagjx.supabase.co`, région du projet). Les migrations versionnées se trouvent dans [`supabase/migrations/`](supabase/migrations/) et ne doivent plus être modifiées après application : toute évolution passe par une nouvelle migration.

---

## 1. Principes

- **PostgreSQL** hébergé par Supabase, schéma `public` pour les données applicatives ; `auth.users` reste géré par Supabase Auth.
- **RLS activée sur les 23 tables**, dès leur création, sans exception.
- **Privilèges au moindre privilège** : `REVOKE ALL` sur les tables, séquences et fonctions publiques, puis `GRANT` explicites à `anon`, `authenticated` et `service_role` (migration `..._rls_policies_and_grants.sql`).
- **Migrations versionnées** dans `supabase/migrations/` (`AAAAMMJJHHMMSS_description.sql`), jamais modifiées après application.
- Identifiants : `uuid` générés par `gen_random_uuid()`. Horodatage : `timestamptz not null default now()`.
- Clés étrangères explicites avec `on delete` adapté (`cascade` pour les données possédées, `set null` pour les références éditoriales, `restrict` pour les validateurs humains).
- Contraintes `CHECK` pour les invariants métier, index sur les colonnes filtrées ou triées.
- Fonctions `security definer` avec `set search_path = ''` et nommage qualifié (`public.*`, `auth.*`).
- **Le rôle utilisateur vit dans `user_roles`**, jamais dans les métadonnées `auth.users` (modifiables par l'utilisateur).
- **Aucune extension PostgreSQL n'est requise** (pas de `citext`, pas de `pgcrypto`) : la normalisation et la validation des e-mails sont assurées par des contraintes `CHECK`.

### Migrations appliquées

| Ordre | Fichier                                             | Contenu                                                                                                                                  |
| ----- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `20261216233000_phase3_foundation.sql`              | 14 types énumérés, fonction `set_updated_at()`                                                                                           |
| 2     | `20261216233100_phase3_schema.sql`                  | 23 tables, contraintes, index, triggers, RLS activée, fonctions `is_admin()`, `has_role()`, `handle_new_user()`, `record_article_view()` |
| 3     | `20261216233200_phase3_reference_data.sql`          | Langues `fr` (défaut) et `en`, 12 catégories et leurs 24 traductions FR/EN                                                               |
| 4     | `20261216233300_phase3_rls_policies_and_grants.sql` | Politiques RLS et privilèges explicites par table et par rôle                                                                            |

---

## 2. Types énumérés (14)

| Type                  | Valeurs                                                                                              | Usage                                                                |
| --------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `user_role`           | `visitor`, `free`, `pro`, `business`, `admin`                                                        | Rôles (`visitor` = anonyme, non stocké ; interdit dans `user_roles`) |
| `article_status`      | `draft`, `pending_review`, `published`, `rejected`, `archived`                                       | Cycle de vie d'un article                                            |
| `criticality_level`   | `low`, `medium`, `high`, `critical`                                                                  | Criticité éditoriale d'un article                                    |
| `cve_severity`        | `none`, `low`, `medium`, `high`, `critical`                                                          | Qualificatif CVSS d'une vulnérabilité                                |
| `ai_analysis_level`   | `quick_summary`, `technical_analysis`, `deep_analysis`                                               | Niveau d'analyse IA                                                  |
| `ai_analysis_status`  | `pending`, `completed`, `failed`, `rejected`                                                         | État d'une analyse IA                                                |
| `translation_status`  | `draft`, `pending_review`, `published`, `rejected`                                                   | État d'une traduction                                                |
| `source_kind`         | `rss`, `gmail`, `api`, `vendor`, `official`, `manual`                                                | Type de source                                                       |
| `ingest_status`       | `received`, `processing`, `processed`, `duplicate`, `failed`, `rejected`                             | État d'un élément ingéré                                             |
| `automation_status`   | `running`, `success`, `partial`, `failed`                                                            | État d'une exécution n8n                                             |
| `subscription_status` | `active`, `trialing`, `past_due`, `canceled`, `incomplete`, `incomplete_expired`, `unpaid`, `paused` | Statut d'abonnement (Stripe)                                         |
| `notification_type`   | `new_article`, `critical_vulnerability`, `daily_digest`, `weekly_digest`, `system`                   | Type de notification                                                 |
| `alert_frequency`     | `instant`, `daily`, `weekly`                                                                         | Fréquence des alertes personnalisées                                 |
| `newsletter_status`   | `pending`, `confirmed`, `unsubscribed`                                                               | Statut d'abonné newsletter (double opt-in)                           |

---

## 3. Tables (23)

### 3.1 `languages` — langues supportées

| Colonne        | Type       | Contraintes                                                    |
| -------------- | ---------- | -------------------------------------------------------------- |
| `code`         | `text`     | PK, `CHECK` BCP 47 (`^[a-z]{2}(-[A-Za-z]{2,4})?$`)             |
| `english_name` | `text`     | not null, 1–80 caractères après `btrim`                        |
| `native_name`  | `text`     | not null, 1–80 caractères après `btrim`                        |
| `is_active`    | `boolean`  | not null default true                                          |
| `is_default`   | `boolean`  | not null default false — index unique partiel : un seul défaut |
| `sort_order`   | `smallint` | not null default 0                                             |

Seed : `fr` (défaut), `en`. Ajouter une langue = insérer une ligne + ses traductions.

### 3.2 `profiles`

| Colonne                    | Type          | Contraintes                                              |
| -------------------------- | ------------- | -------------------------------------------------------- |
| `id`                       | `uuid`        | PK, FK → `auth.users(id)` on delete cascade              |
| `display_name`             | `text`        | nullable, 2–80 caractères si renseigné                   |
| `avatar_url`               | `text`        | nullable, `CHECK` commence par `https://`                |
| `locale`                   | `text`        | default `'fr'`, FK → `languages(code)` on update cascade |
| `created_at`, `updated_at` | `timestamptz` | not null default now()                                   |

Créé automatiquement par le trigger `on_auth_user_created` (`handle_new_user()`).

### 3.3 `user_roles`

| Colonne                    | Type          | Contraintes                                                    |
| -------------------------- | ------------- | -------------------------------------------------------------- |
| `user_id`                  | `uuid`        | PK, FK → `auth.users(id)` on delete cascade                    |
| `role`                     | `user_role`   | not null default `free`, `CHECK (role <> 'visitor')`           |
| `granted_by`               | `uuid`        | default `auth.uid()`, FK → `auth.users(id)` on delete set null |
| `created_at`, `updated_at` | `timestamptz` | not null default now()                                         |

Un utilisateur = un rôle. Seul un `admin` peut insérer, modifier ou supprimer une ligne ; chaque utilisateur ne lit que la sienne. Index sur `(role)`.

### 3.4 `categories` et `category_translations`

`categories` : `id uuid PK`, `slug text unique not null` (`^[a-z0-9]+(-[a-z0-9]+)*$`), `icon text` (≤ 50 caractères), `color text` (`^#[0-9A-Fa-f]{6}$`), `sort_order smallint not null default 0`, `is_active boolean not null default true`, `created_at`, `updated_at` (trigger).

`category_translations` : `category_id uuid` FK → `categories(id)` on delete cascade, `locale text` FK → `languages(code)` on update cascade, `name text not null` (1–120), `description text` (≤ 600), PK (`category_id`, `locale`). Index sur `(locale)`.

**Seed des 12 catégories** (slugs définitifs, libellés FR / EN) :

| Ordre | Slug                 | Nom FR                      | Nom EN                  |
| ----- | -------------------- | --------------------------- | ----------------------- |
| 1     | `vulnerabilities`    | Vulnérabilités              | Vulnerabilities         |
| 2     | `ransomware-malware` | Ransomwares & malwares      | Ransomware & malware    |
| 3     | `threat-actors`      | Groupes de menaces          | Threat actors           |
| 4     | `network`            | Sécurité réseau             | Network security        |
| 5     | `cloud`              | Sécurité cloud              | Cloud security          |
| 6     | `application`        | Sécurité applicative        | Application security    |
| 7     | `supply-chain`       | Chaîne d'approvisionnement  | Supply chain            |
| 8     | `ai`                 | IA & cybersécurité          | AI & cybersecurity      |
| 9     | `data-privacy`       | Données & vie privée        | Data & privacy          |
| 10    | `industrial`         | Systèmes industriels        | Industrial systems      |
| 11    | `regulation`         | Réglementation & conformité | Regulation & compliance |
| 12    | `incident-response`  | Réponse à incident          | Incident response       |

Chaque catégorie possède une description courte en FR et EN (24 traductions). Les catégories sont gérables depuis l'administration (Phase 7).

### 3.5 `sources`

| Colonne                    | Type          | Contraintes                                  |
| -------------------------- | ------------- | -------------------------------------------- |
| `id`                       | `uuid`        | PK, `gen_random_uuid()`                      |
| `name`                     | `text`        | not null, 1–160 caractères                   |
| `slug`                     | `text`        | unique not null (`^[a-z0-9]+(-[a-z0-9]+)*$`) |
| `kind`                     | `source_kind` | not null                                     |
| `url`, `feed_url`          | `text`        | nullable, `CHECK` commence par `https://`    |
| `gmail_label`              | `text`        | ex. `CYBER-NEWS`                             |
| `reliability`              | `smallint`    | nullable, entre 1 et 5                       |
| `is_active`                | `boolean`     | not null default true                        |
| `last_fetched_at`          | `timestamptz` | nullable                                     |
| `created_at`, `updated_at` | `timestamptz` | not null default now()                       |

Index sur `(is_active)`. `feed_url` et `gmail_label` ne sont pas exposés aux clients (`anon`/`authenticated` non-admin) : seules les colonnes `id, name, slug, kind, url, reliability, is_active, created_at, updated_at` sont accordées en lecture.

### 3.6 `articles`

| Colonne                     | Type                | Contraintes                                                                                                                               |
| --------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                        | `uuid`              | PK, `gen_random_uuid()`                                                                                                                   |
| `slug`                      | `text`              | unique not null (`^[a-z0-9]+(-[a-z0-9]+)*$`)                                                                                              |
| `status`                    | `article_status`    | not null default `draft`                                                                                                                  |
| `criticality`               | `criticality_level` | nullable (non évaluée)                                                                                                                    |
| `source_id`                 | `uuid`              | FK → `sources(id)` on delete set null                                                                                                     |
| `source_url`                | `text`              | not null, `CHECK` `https://`                                                                                                              |
| `source_name`               | `text`              | nullable                                                                                                                                  |
| `original_locale`           | `text`              | not null, FK → `languages(code)` on update cascade                                                                                        |
| `original_title`            | `text`              | not null, 1–500 caractères                                                                                                                |
| `original_summary`          | `text`              | nullable                                                                                                                                  |
| `original_content`          | `text`              | extrait court uniquement (droit d'auteur)                                                                                                 |
| `image_url`                 | `text`              | nullable, `CHECK` `https://` (licence/autorisation vérifiée)                                                                              |
| `image_credit`              | `text`              | nullable                                                                                                                                  |
| `title`                     | `text`              | not null, 1–300 caractères (titre publié, langue par défaut)                                                                              |
| `summary`                   | `text`              | résumé court                                                                                                                              |
| `technical_analysis`        | `text`              | analyse technique                                                                                                                         |
| `deep_analysis`             | `text`              | analyse approfondie                                                                                                                       |
| `potential_impacts`         | `text[]`            | not null default `'{}'`                                                                                                                   |
| `affected_audiences`        | `text[]`            | not null default `'{}'`                                                                                                                   |
| `defensive_recommendations` | `text[]`            | not null default `'{}'`                                                                                                                   |
| `reference_links`           | `jsonb`             | not null default `'[]'`, `CHECK` tableau JSON — `[{title, url, publisher}]` (nommée `reference_links`, `references` étant réservé en SQL) |
| `glossary`                  | `jsonb`             | not null default `'[]'`, `CHECK` tableau JSON — `[{term, definition}]`                                                                    |
| `confirmed_facts`           | `text[]`            | not null default `'{}'`                                                                                                                   |
| `hypotheses`                | `text[]`            | not null default `'{}'`                                                                                                                   |
| `is_featured`               | `boolean`           | not null default false                                                                                                                    |
| `is_premium`                | `boolean`           | not null default false                                                                                                                    |
| `view_count`                | `integer`           | not null default 0, `CHECK >= 0`                                                                                                          |
| `published_at`              | `timestamptz`       | requis si `status = published`                                                                                                            |
| `created_by`                | `uuid`              | FK → `auth.users(id)` on delete set null                                                                                                  |
| `validated_by`              | `uuid`              | FK → `auth.users(id)` on delete **restrict** (traçabilité humaine)                                                                        |
| `validated_at`              | `timestamptz`       | requis si `status = published`                                                                                                            |
| `search_vector`             | `tsvector`          | généré toujours stocké (`to_tsvector('simple', …)` sur titre, résumé, titre/summary original, analyses)                                   |
| `created_at`, `updated_at`  | `timestamptz`       | not null default now()                                                                                                                    |

Contrainte `articles_published_requires_validation` : si `status = 'published'`, alors `published_at`, `validated_by` et `validated_at` sont tous non nuls.

Index : `(status, published_at desc)`, `(criticality, published_at desc)`, `(source_id)`, `(published_at desc) where is_featured`, `(is_premium) where is_premium`, GIN sur `search_vector`.

### 3.7 `article_translations`

`article_id uuid` FK → `articles(id)` on delete cascade, `locale text` FK → `languages(code)` on update cascade, `title text not null` (1–300), `summary`, `technical_analysis`, `deep_analysis`, `potential_impacts text[]`, `affected_audiences text[]`, `defensive_recommendations text[]`, `glossary jsonb` (tableau JSON), `status translation_status not null default 'draft'`, `translated_by uuid` FK → `auth.users(id)` on delete set null, `validated_by uuid` FK → `auth.users(id)` on delete restrict, `validated_at timestamptz`, `created_at`, `updated_at` (trigger). PK (`article_id`, `locale`), index `(locale, status)`.

Contrainte `article_translations_published_requires_validation` : si `status = 'published'`, alors `validated_by` et `validated_at` sont non nuls. Le contenu original reste dans `articles`.

### 3.8 `article_categories`

`article_id uuid` FK → `articles(id)` on delete cascade, `category_id uuid` FK → `categories(id)` on delete cascade, PK (`article_id`, `category_id`), index sur `(category_id)`.

### 3.9 `ingest_items` — idempotence de l'ingestion

`id uuid PK`, `source_id uuid` FK → `sources(id)` on delete set null, `external_id text`, `canonical_url text` (`https://` ou null), `url_hash text unique not null` (32–128 caractères), `content_hash text`, `title text`, `excerpt text`, `raw_payload jsonb` (objet JSON ou null, tronqué), `status ingest_status not null default 'received'`, `article_id uuid` FK → `articles(id)` on delete set null, `error_message text`, `attempts smallint not null default 0` (`CHECK >= 0`), `received_at timestamptz not null default now()`, `processed_at timestamptz`.

Index : `(status)`, `(source_id)`, `(article_id)`, `(received_at desc)`. Écriture réservée à `service_role` (API interne / n8n) ; lecture réservée aux admins.

### 3.10 `ai_analyses`

`id uuid PK`, `article_id uuid` FK → `articles(id)` on delete cascade (nullable), `ingest_item_id uuid` FK → `ingest_items(id)` on delete set null, `level ai_analysis_level not null`, `status ai_analysis_status not null default 'pending'`, `content jsonb` (objet JSON ou null, sortie structurée validée), `model text`, `prompt_version text not null`, `input_tokens integer` (`>= 0`), `output_tokens integer` (`>= 0`), `estimated_cost_usd numeric(10,6)` (`>= 0`), `error_message text`, `validated_by uuid` FK → `auth.users(id)` on delete set null, `validated_at timestamptz`, `created_at timestamptz not null default now()`.

Index : `(article_id)`, `(ingest_item_id)`, `(status)`, `(created_at desc)`. Alimente le suivi des erreurs IA et des coûts dans l'administration ; écriture `service_role` uniquement, lecture admin.

Phase 5 (sans changement de schéma) : `content` contient `{ fingerprint, output, references, cve_ids, dropped, provider_request_id }` pour une analyse `completed` (`null` pour `failed`). L'empreinte SHA-256 sert de clé de cache et est filtrée via le chemin JSON `content->>fingerprint` (vérifié sur PostgREST) ; le plafond mensuel additionne `estimated_cost_usd` des lignes du mois (au plus les 5 000 plus récentes). Une colonne dédiée indexée pourra remplacer ce filtre JSON si le volume l'exige.

### 3.11 `vulnerabilities`

`id uuid PK`, `cve_id text unique not null` (`CHECK` `^CVE-[0-9]{4}-[0-9]{4,}$`), `title text`, `description text not null` (≥ 1 caractère, source officielle), `cvss_score numeric(3,1)` (entre 0 et 10, jamais calculé par IA), `cvss_vector text`, `severity cve_severity`, `exploited_in_wild boolean not null default false` (source CISA KEV), `affected_products jsonb not null default '[]'` (tableau), `affected_versions text[] not null default '{}'`, `remediation text`, `patches jsonb not null default '[]'` (tableau), `official_sources jsonb not null default '[]'` (tableau, URL obligatoires), `published_at`, `last_modified_at`, `created_at`, `updated_at` (trigger).

Index : `(published_at desc)`, `(severity, cvss_score desc)`, `(exploited_in_wild) where exploited_in_wild`. **Aucune CVE ni aucun score CVSS n'est inventé** : les données proviennent de NVD, CISA KEV et des avis éditeurs. Lecture publique, écriture admin/`service_role`.

### 3.12 `bookmarks`

`user_id uuid` FK → `auth.users(id)` on delete cascade, `article_id uuid` FK → `articles(id)` on delete cascade, `created_at timestamptz not null default now()`, PK (`user_id`, `article_id`), index sur `(article_id)`.

### 3.13 `reading_history`

`user_id uuid` FK → `auth.users(id)` on delete cascade, `article_id uuid` FK → `articles(id)` on delete cascade, `read_at timestamptz not null default now()`, `progress smallint` (entre 0 et 100 ou null), PK (`user_id`, `article_id`), index `(user_id, read_at desc)` et `(article_id)`.

### 3.14 `user_preferences`

`user_id uuid PK` FK → `auth.users(id)` on delete cascade, `locale text not null default 'fr'` FK → `languages(code)` on update cascade, `email_notifications boolean not null default true`, `push_notifications boolean not null default false`, `alert_frequency alert_frequency not null default 'weekly'`, `created_at`, `updated_at` (trigger). Créée à l'inscription.

### 3.15 `user_favorite_categories`

`user_id uuid` FK → `auth.users(id)` on delete cascade, `category_id uuid` FK → `categories(id)` on delete cascade, `created_at timestamptz not null default now()`, PK (`user_id`, `category_id`), index sur `(category_id)`.

### 3.16 `alerts` — alertes personnalisées

`id uuid PK`, `user_id uuid not null` FK → `auth.users(id)` on delete cascade, `name text not null` (1–120), `keywords text[] not null default '{}'`, `category_ids uuid[] not null default '{}'`, `min_criticality criticality_level`, `frequency alert_frequency not null default 'daily'`, `is_active boolean not null default true`, `created_at`, `updated_at` (trigger). Index sur `(user_id)`.

### 3.17 `subscriptions`

| Colonne                                      | Type                  | Contraintes                                                  |
| -------------------------------------------- | --------------------- | ------------------------------------------------------------ |
| `id`                                         | `uuid`                | PK, `gen_random_uuid()`                                      |
| `user_id`                                    | `uuid`                | unique not null, FK → `auth.users(id)` on delete cascade     |
| `plan`                                       | `text`                | not null default `free`, `CHECK` (`free`, `pro`, `business`) |
| `status`                                     | `subscription_status` | not null default `active`                                    |
| `stripe_customer_id`                         | `text`                | unique, nullable                                             |
| `stripe_subscription_id`                     | `text`                | unique, nullable                                             |
| `stripe_price_id`                            | `text`                | nullable                                                     |
| `current_period_start`, `current_period_end` | `timestamptz`         | nullable                                                     |
| `cancel_at_period_end`                       | `boolean`             | not null default false                                       |
| `created_at`, `updated_at`                   | `timestamptz`         | not null default now() (trigger)                             |

Créée à l'inscription avec `plan = 'free'` et `status = 'active'`. **Aucune donnée de carte bancaire n'est stockée.** Seule cette table, alimentée par le webhook Stripe signé (`service_role`) en Phase 9, fera foi pour les restrictions Premium ; les clients authentifiés n'ont qu'un accès `SELECT` à leur propre ligne.

### 3.18 `newsletter_subscribers`

`id uuid PK`, `email text unique not null` (`CHECK` : minuscules, ≤ 320 caractères, format simple `local@domaine.tld`), `locale text not null default 'fr'` FK → `languages(code)` on update cascade, `user_id uuid` FK → `auth.users(id)` on delete set null, `status newsletter_status not null default 'pending'`, `confirmation_token_hash text` (le jeton n'est jamais stocké en clair), `confirmed_at`, `unsubscribed_at`, `created_at`, `updated_at` (trigger). Index : `(status)`, `(user_id)`.

`confirmation_sent_at` (lien valable 48 h) et `unsubscribe_token uuid unique` s'ajoutent en Phase 9. Écriture réservée aux fonctions `request_newsletter`, `confirm_newsletter` et `unsubscribe_newsletter` (`service_role`) ; les admins lisent tout sauf les jetons et ne modifient rien. Supprimer un compte à l'adresse confirmée efface l'abonnement de même adresse (trigger sur `auth.users`).

Tables d'envoi, sans aucun accès client : `newsletter_requests` (demandes des dernières 24 h, par empreinte de visiteur), `newsletter_issues` (un numéro par jeudi 8 h, heure de Paris), `newsletter_issue_articles` (sélection figée) et `newsletter_deliveries` (un envoi par abonné et par numéro ; son `id` est la clé d'idempotence). `claim_newsletter` prépare le numéro, réserve les envois et efface les données périmées ; `finish_newsletter_delivery` note l'issue ; `newsletter_stats` donne les chiffres aux admins.

### 3.19 `notifications`

`id uuid PK`, `user_id uuid not null` FK → `auth.users(id)` on delete cascade, `type notification_type not null`, `title text not null` (1–200), `body text`, `link text` (`CHECK` commence par `/` ou `https://`), `article_id uuid` FK → `articles(id)` on delete set null, `read_at timestamptz`, `created_at timestamptz not null default now()`. Index : `(user_id, created_at desc)`, `(user_id) where read_at is null`, `(article_id)`.

Créées côté serveur (`service_role`) ; l'utilisateur peut uniquement lire les siennes, mettre à jour `read_at` (seule colonne accordée en `UPDATE`) et les supprimer.

### 3.20 `admin_logs`

`id bigint generated always as identity PK`, `actor_id uuid` FK → `auth.users(id)` on delete set null, `action text not null` (1–120, ex. `article.published`, `role.updated`, `source.created`), `entity_type text`, `entity_id text`, `metadata jsonb not null default '{}'` (objet JSON, avant/après sans secret), `ip_hash text`, `created_at timestamptz not null default now()`. Index : `(created_at desc)`, `(actor_id)`, `(entity_type, entity_id)`.

Insertion uniquement via `service_role` (fonctions serveur) ; lecture réservée aux admins (y compris pour l'admin : aucune insertion directe avec le JWT utilisateur).

### 3.21 `automation_logs`

`id bigint generated always as identity PK`, `run_id text not null`, `workflow_name text not null`, `step text`, `status automation_status not null`, `source_id uuid` FK → `sources(id)` on delete set null, `ingest_item_id uuid` FK → `ingest_items(id)` on delete set null, `article_id uuid` FK → `articles(id)` on delete set null, `message text`, `error_details jsonb`, `duration_ms integer` (`>= 0` ou null), `created_at timestamptz not null default now()`. Index : `(created_at desc)`, `(run_id)`, `(status)`. Écriture `service_role`, lecture admin.

### 3.22 `article_views` — statistiques de lecture

`id bigint generated always as identity PK`, `article_id uuid not null` FK → `articles(id)` on delete cascade, `viewed_at timestamptz not null default now()`, `visitor_hash text not null` (`CHECK` hexadécimal 32–128 caractères, empreinte anonyme sans IP en clair). Index : `(article_id, viewed_at desc)`.

Aucun accès direct des clients : seule la fonction `record_article_view()` écrit, et uniquement pour un article `published`. Lecture réservée aux admins.

### 3.23 Notifications sur l'appareil

Tables du serveur, sans aucun accès client, même administrateur :

- `push_subscriptions` : un appareil activé (compte, session, adresse d'envoi unique, clés de chiffrement), dix au plus par compte. Effacé quand sa session prend fin ou quand l'appareil n'existe plus.
- `push_messages` : un envoi par appareil et par passage ; son `id` sert d'étiquette sur l'appareil. Gardé 2 jours.
- `push_message_items` : notifications regroupées dans un envoi.

Fonctions `save_push_subscription`, `has_push_subscription`, `delete_push_subscription`, `claim_push_messages` et `finish_push_message` (`service_role`). La réservation lit `auth.sessions`.

### 3.24 `rate_limits`

`key text PK` (empreinte de l'action et du visiteur), `hits integer`, `expires_at timestamptz`. Aucun accès client. Fonctions `take_rate_limit` (compte un essai, ou retourne les secondes à attendre) et `release_rate_limit` (rend un essai réussi), réservées à `service_role`. Les lignes expirées sont effacées par les appels suivants.

---

## 4. Fonctions et triggers

| Fonction                                                             | Type                                                      | Rôle                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public.set_updated_at()`                                            | trigger `plpgsql`, `search_path = ''`                     | Met `updated_at = now()` avant chaque `UPDATE` (11 tables)                                                                                                                                                                                                                                                                                                  |
| `public.is_admin()`                                                  | `sql`, `stable`, `security definer`, `search_path = ''`   | `true` si `auth.uid()` détient le rôle `admin` dans `user_roles`                                                                                                                                                                                                                                                                                            |
| `public.has_role(required_roles public.user_role[])`                 | `sql`, `stable`, `security definer`, `search_path = ''`   | `true` si le rôle courant appartient au tableau (gardes Premium : `pro`, `business`, `admin`)                                                                                                                                                                                                                                                               |
| `public.handle_new_user()`                                           | trigger `plpgsql`, `security definer`, `search_path = ''` | `AFTER INSERT` sur `auth.users` : crée `profiles` (nom affiché issu de `raw_user_meta_data.display_name`, tronqué à 80 et ignoré si < 2 caractères ; `locale` issue de `raw_user_meta_data.locale` si langue active, sinon langue par défaut), `user_roles` (`free`), `user_preferences` et `subscriptions` (`free`, `active`), en `on conflict do nothing` |
| `public.record_article_view(p_article_id uuid, p_visitor_hash text)` | `plpgsql`, `security definer`, `search_path = ''`         | Valide l'empreinte (`^[0-9a-f]{32,128}$`, sinon erreur `22023` `invalid_visitor_hash`), ignore silencieusement un article inexistant ou non publié, insère la vue dans `article_views`                                                                                                                                                                      |

Triggers `set_updated_at` sur : `categories`, `profiles`, `user_roles`, `user_preferences`, `subscriptions`, `sources`, `articles`, `article_translations`, `vulnerabilities`, `alerts`, `newsletter_subscribers`.

Exécution des fonctions : `is_admin()` et `has_role()` sont exécutables par `authenticated` et `service_role` (révoquées pour `public` et `anon`) ; `record_article_view()` est exécutable par `anon`, `authenticated` et `service_role` ; `handle_new_user()` et `set_updated_at()` ne sont pas appelables directement par les clients.

---

## 5. Relations principales

```text
auth.users 1──1 profiles
auth.users 1──1 user_roles
auth.users 1──1 user_preferences
auth.users 1──N user_favorite_categories ──N──1 categories
auth.users 1──1 subscriptions
auth.users 1──N bookmarks ──N──1 articles
auth.users 1──N reading_history ──N──1 articles
auth.users 1──N notifications ──0..1── articles
auth.users 1──N alerts
auth.users 0..1──N newsletter_subscribers
auth.users 1──N articles (created_by) / articles (validated_by, on delete restrict) / ai_analyses (validated_by)

sources 1──N articles
sources 1──N ingest_items
articles N──N categories               (article_categories)
articles 1──N article_translations
articles 1──N ai_analyses
articles 1──N article_views
ingest_items 0..1──1 articles
ingest_items 1──N ai_analyses
languages 1──N profiles, category_translations, article_translations,
              articles.original_locale, newsletter_subscribers, user_preferences
```

---

## 6. Politiques RLS et privilèges

Toutes les tables ont `ENABLE ROW LEVEL SECURITY`. Les politiques sont **permissives** (OR entre elles) ; les privilèges de table sont accordés en complément. `service_role` reçoit `ALL` sur les tables, séquences et fonctions et contourne la RLS pour les webhooks et tâches serveur.

### Matrice par table

| Table                      | `anon`                                                                                                                       | `authenticated` (non-admin)                                                                                                                                                           | `admin` (`authenticated` + `is_admin()`)     | `service_role` |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | -------------- |
| `languages`                | `SELECT` lignes actives                                                                                                      | `SELECT` actives                                                                                                                                                                      | `SELECT` toutes + `INSERT`/`UPDATE`/`DELETE` | tout           |
| `categories`               | `SELECT` actives                                                                                                             | `SELECT` actives                                                                                                                                                                      | `SELECT` toutes + `INSERT`/`UPDATE`/`DELETE` | tout           |
| `category_translations`    | `SELECT` si catégorie visible (donc active)                                                                                  | idem                                                                                                                                                                                  | `SELECT` toutes + `INSERT`/`UPDATE`/`DELETE` | tout           |
| `profiles`                 | aucun accès                                                                                                                  | `SELECT` sa ligne ; `UPDATE` de `display_name`, `avatar_url`, `locale` uniquement                                                                                                     | `SELECT` toutes + `UPDATE`                   | tout           |
| `user_roles`               | aucun accès                                                                                                                  | `SELECT` sa ligne uniquement                                                                                                                                                          | `SELECT` toutes + `INSERT`/`UPDATE`/`DELETE` | tout           |
| `user_preferences`         | aucun accès                                                                                                                  | `SELECT`/`INSERT`/`UPDATE`/`DELETE` de sa ligne (`user_id = auth.uid()`)                                                                                                              | `SELECT` toutes                              | tout           |
| `user_favorite_categories` | aucun accès                                                                                                                  | `SELECT`/`INSERT`/`DELETE` de ses lignes                                                                                                                                              | `SELECT` toutes                              | tout           |
| `subscriptions`            | aucun accès                                                                                                                  | `SELECT` sa ligne uniquement (écriture interdite)                                                                                                                                     | `SELECT` toutes                              | tout           |
| `sources`                  | `SELECT` actives, colonnes publiques uniquement                                                                              | idem                                                                                                                                                                                  | `SELECT` toutes + `INSERT`/`UPDATE`/`DELETE` | tout           |
| `articles`                 | `SELECT` si `published` ET `not is_premium`                                                                                  | `SELECT` ses propres articles (`created_by = auth.uid()`, tous statuts) + `published` non premium + `published` premium si rôle `pro`/`business`/`admin` ; aucune écriture sauf admin | tout                                         | tout           |
| `article_translations`     | `SELECT` si traduction `published` ET article parent `published` non premium (RLS de `articles` appliquée à la sous-requête) | idem, avec l'accès Premium selon le rôle                                                                                                                                              | tout                                         | tout           |
| `article_categories`       | `SELECT` si l'article parent est visible via sa RLS                                                                          | idem                                                                                                                                                                                  | `SELECT` toutes + `INSERT`/`UPDATE`/`DELETE` | tout           |
| `vulnerabilities`          | `SELECT` toutes                                                                                                              | `SELECT` toutes                                                                                                                                                                       | `SELECT` toutes + `INSERT`/`UPDATE`/`DELETE` | tout           |
| `ingest_items`             | aucun accès                                                                                                                  | aucun accès                                                                                                                                                                           | `SELECT` toutes (aucune écriture client)     | tout           |
| `ai_analyses`              | aucun accès                                                                                                                  | aucun accès                                                                                                                                                                           | `SELECT` toutes (aucune écriture client)     | tout           |
| `admin_logs`               | aucun accès                                                                                                                  | aucun accès                                                                                                                                                                           | `SELECT` toutes (aucune écriture client)     | tout           |
| `automation_logs`          | aucun accès                                                                                                                  | aucun accès                                                                                                                                                                           | `SELECT` toutes (aucune écriture client)     | tout           |
| `article_views`            | aucun accès (écriture via `record_article_view()`)                                                                           | aucun accès (écriture via `record_article_view()`)                                                                                                                                    | `SELECT` toutes (aucune écriture directe)    | tout           |
| `bookmarks`                | aucun accès                                                                                                                  | `SELECT`/`INSERT`/`DELETE` de ses lignes                                                                                                                                              | `SELECT` toutes                              | tout           |
| `reading_history`          | aucun accès                                                                                                                  | `SELECT`/`INSERT`/`UPDATE`/`DELETE` de ses lignes                                                                                                                                     | `SELECT` toutes                              | tout           |
| `alerts`                   | aucun accès                                                                                                                  | `SELECT`/`INSERT`/`UPDATE`/`DELETE` de ses lignes                                                                                                                                     | `SELECT` toutes                              | tout           |
| `notifications`            | aucun accès                                                                                                                  | `SELECT` les siennes, `UPDATE` de `read_at` uniquement, `DELETE` des siennes ; aucune création                                                                                        | `SELECT` toutes                              | tout           |
| `newsletter_subscribers`   | aucun accès                                                                                                                  | aucun accès                                                                                                                                                                           | `SELECT` toutes, sauf les jetons             | tout           |

**Règles structurantes :**

- Le rôle n'est **jamais** lu dans `user_metadata` ou `app_metadata` pour autoriser une écriture : seules les fonctions `is_admin()` / `has_role()` interrogeant `user_roles` font foi.
- La RLS de `articles` est la garde Premium et la garantie de validation humaine au niveau base : les rôles non autorisés ne voient ni brouillons, ni `pending_review`, ni `rejected`, ni `archived`, ni articles premium. Les sous-requêtes de `article_translations` et `article_categories` sont soumises à cette RLS.
- Les tables d'ingestion, d'analyses IA, de journaux, de vues et de newsletter ne sont **jamais** modifiables directement par un client, même administrateur : seules les fonctions serveur / `service_role` écrivent.
- Le client admin (`src/lib/supabase/admin.ts`) est protégé par `server-only` et n'est jamais utilisé pour répondre directement à une requête utilisateur sans contrôle d'autorisation préalable.

---

## 7. Vérification de la base et de la RLS

```bash
npm run verify:db    # nécessite .env.local avec URL, clé publiable et clé secrète
```

Le script [`scripts/verify-database.mjs`](scripts/verify-database.mjs) exécute une matrice de **250 contrôles** contre le projet Supabase cible :

- création de 6 comptes de test (deux `free` distincts A et B, un `pro`, un `business`, un `admin` via `service_role`, un compte « ghost » sans lignes applicatives) ;
- vérification du trigger `handle_new_user()` (profil, rôle `free`, préférences, abonnement `free`/`active`) ;
- tests `anon`, `authenticated` (chaque utilisateur) et `admin` sur **chacune des 23 tables** : lecture autorisée/interdite, création, modification, suppression, cloisonnement entre utilisateurs, colonnes non accordées, lignes inactives masquées ;
- fonctions `is_admin()` / `has_role()` (admin, free, pro, business, anon) ;
- visibilité des articles : publié gratuit, premium (masqué pour `anon`/`free`, visible pour `pro`/`business`/`admin`), brouillon de l'auteur, brouillon d'un autre, `pending_review`, `rejected`, `archived`, traductions et associations de catégories ;
- contraintes de validation : publication sans `published_at`/`validated_by`/`validated_at` refusée, traduction publiée sans validation refusée ;
- `record_article_view()` : 3 vues valides enregistrées, empreinte invalide rejetée (`22023`), brouillon ignoré, insertion directe refusée même pour l'admin ;
- CRUD administrateur (source, catégorie, langue, rôle, profil d'un autre utilisateur, abonnement, newsletter) ;
- **nettoyage** en `finally` des comptes et lignes créés, avec vérification de l'absence de résidus.

**Dernier résultat : 250/250 contrôles réussis** (voir [SECURITY.md](SECURITY.md) § 5). À exécuter uniquement sur un projet de développement / staging : le script modifie temporairement la base cible.

---

## 8. Application des migrations et exploitation

### Projet Supabase hébergé (cible actuelle)

Les quatre migrations ont été appliquées via le **Dashboard Supabase > SQL Editor** (concaténées dans l'ordre, car la CLI n'était pas authentifiée sur le poste). Pour toute nouvelle migration :

```bash
# Option A — CLI Supabase (recommandé)
npx supabase login
npx supabase link --project-ref csysfohgadnegoweagjx
npx supabase db push          # applique les migrations non encore appliquées

# Option B — Dashboard > SQL Editor : coller le contenu de la nouvelle migration
```

> Ne jamais exécuter `supabase db reset` sur le projet hébergé : cette commande est réservée au développement local.

### Développement local (optionnel, Docker)

```bash
npx supabase start
npx supabase db reset          # rejoue les 4 migrations + seed.sql
```

### PostgreSQL sans Supabase (en cours de remplacement)

> **Étapes 1 et 2 sur 3 livrées** : base, connexion directe et comptes. Les articles, réglages, alertes et l'administration lisent encore Supabase, qui ne connaît pas ces nouveaux comptes : ces pages restent vides ou en erreur jusqu'à l'étape 3.

```bash
node scripts/setup-database.mjs --port 5433   # port de votre PostgreSQL, 5432 par défaut
```

- La commande demande le mot de passe administrateur, puis crée la base `cyberbrief` et le compte `cyberbrief_app`. Elle applique `database/` puis `supabase/migrations/` et écrit `DATABASE_URL` et `AUTH_SECRET` dans `.env.local`. La relancer n'applique que les nouvelles migrations.
- Elle refuse une base qui contient les tables d'un autre projet et une migration modifiée après coup. La liste des migrations passées est dans `internal.migrations`.
- `cyberbrief_app` n'a **aucun droit propre**. Chaque demande passe par `src/server/db/` et choisit une identité le temps d'une transaction : `asVisitor`, `asUser(id)` ou `asService`. Les règles RLS s'appliquent comme avant.
- Comptes : `auth.users`, `auth.accounts` (empreintes des mots de passe), `auth.sessions` et `auth.verifications`, lus par le seul rôle `cyberbrief_auth`. Suspendre un compte et fermer ses sessions : `update auth.users set banned_until = '2030-01-01' where email = '…';`
- Les dates sont lues en texte, à la microseconde : `updated_at` sert de version dans l'administration.

### Tests sur un PostgreSQL jetable

```bash
# Serveur local uniquement ; crée deux bases temporaires puis les supprime
TEST_DATABASE_URL=postgresql://postgres:motdepasse@localhost:5432 npm run verify:postgres
TEST_DATABASE_URL=postgresql://postgres:motdepasse@localhost:5432 npm run verify:connection
TEST_DATABASE_URL=postgresql://postgres:motdepasse@localhost:5432 npm run verify:accounts
```

Sous Windows, indiquer aussi le chemin de `psql.exe` dans `PSQL` s'il n'est pas dans le PATH. Pour une nouvelle migration : ajouter ses règles dans `tests/postgres/`, et ses accès dans `droits.sql`. GitHub lance ces tests sur PostgreSQL 17, la version de `supabase/config.jsonc`.

### Sauvegardes et restauration

- Sauvegardes automatiques Supabase (quotidiennes en plan Pro ; export manuel documenté en plan Free).
- Export logique périodique : `npx supabase db dump -f backup.sql` (hors dépôt, jamais de données personnelles dans Git).
- Test de restauration obligatoire avant la mise en production (Phase 12), puis périodiquement.
- Toute migration est testée sur un projet de dev/staging (et la matrice `npm run verify:db` rejouée) avant application en production.
