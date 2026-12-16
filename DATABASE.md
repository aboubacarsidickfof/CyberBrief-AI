# Base de données — CyberBrief AI

> **Statut : schéma cible, planifié pour la Phase 3.** Aucune table n'est encore créée : les Phases 1–2 ne contiennent pas de connexion Supabase. Ce document sert de référence pour rédiger les migrations SQL (`supabase/migrations/`).

---

## 1. Principes

- **PostgreSQL** hébergé par Supabase, schéma `public` pour les données applicatives.
- **RLS activée sur toutes les tables**, dès leur création, sans exception.
- Les migrations sont versionnées dans `supabase/migrations/` (`AAAA-MM-JJHHMMSS_description.sql`), jamais modifiées après application.
- Identifiants : `uuid` générés par `gen_random_uuid()`. Horodatage : `timestamptz not null default now()`.
- Clés étrangères explicites avec `on delete` adapté (`cascade` pour les données possédées, `set null` pour les références éditoriales).
- Contraintes `CHECK` pour les invariants métier, index sur toutes les colonnes filtrées ou triées.
- Fonctions `security definer` (ex. `is_admin()`) avec `set search_path = ''` et nommage qualifié.
- Le rôle utilisateur vit dans `user_roles`, jamais dans les métadonnées `auth.users` (modifiables par l'utilisateur).

---

## 2. Types énumérés

| Type                  | Valeurs                                                                                              | Usage                                   |
| --------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `user_role`           | `visitor`, `free`, `pro`, `business`, `admin`                                                        | Rôles (`visitor` = anonyme, non stocké) |
| `article_status`      | `draft`, `pending_review`, `published`, `rejected`, `archived`                                       | Cycle de vie d'un article               |
| `criticality_level`   | `low`, `medium`, `high`, `critical`                                                                  | Criticité éditoriale d'un article       |
| `cve_severity`        | `none`, `low`, `medium`, `high`, `critical`                                                          | Qualificatif CVSS d'une vulnérabilité   |
| `ai_analysis_level`   | `quick_summary`, `technical_analysis`, `deep_analysis`                                               | Niveau d'analyse IA                     |
| `ai_analysis_status`  | `pending`, `completed`, `failed`, `rejected`                                                         | État d'une analyse IA                   |
| `translation_status`  | `draft`, `pending_review`, `published`, `rejected`                                                   | État d'une traduction                   |
| `source_kind`         | `rss`, `gmail`, `api`, `vendor`, `official`, `manual`                                                | Type de source                          |
| `ingest_status`       | `received`, `processing`, `processed`, `duplicate`, `failed`, `rejected`                             | État d'un élément ingéré                |
| `automation_status`   | `running`, `success`, `partial`, `failed`                                                            | État d'une exécution n8n                |
| `subscription_status` | `active`, `trialing`, `past_due`, `canceled`, `incomplete`, `incomplete_expired`, `unpaid`, `paused` | Statut Stripe                           |
| `notification_type`   | `new_article`, `critical_vulnerability`, `daily_digest`, `weekly_digest`, `system`                   | Type de notification                    |
| `alert_frequency`     | `instant`, `daily`, `weekly`                                                                         | Fréquence des alertes personnalisées    |

---

## 3. Tables

### 3.1 `languages` — langues supportées (complément)

| Colonne        | Type       | Contraintes                                                    |
| -------------- | ---------- | -------------------------------------------------------------- |
| `code`         | `text`     | PK, BCP 47 (`fr`, `en`, …)                                     |
| `english_name` | `text`     | not null                                                       |
| `native_name`  | `text`     | not null                                                       |
| `is_active`    | `boolean`  | not null default true                                          |
| `is_default`   | `boolean`  | not null default false (un seul défaut : index unique partiel) |
| `sort_order`   | `smallint` | not null default 0                                             |

Seed initial : `fr` (défaut), `en`. Ajouter une langue = insérer une ligne + traductions.

### 3.2 `profiles`

| Colonne                    | Type          | Contraintes                                 |
| -------------------------- | ------------- | ------------------------------------------- |
| `id`                       | `uuid`        | PK, FK → `auth.users(id)` on delete cascade |
| `display_name`             | `text`        |                                             |
| `avatar_url`               | `text`        |                                             |
| `locale`                   | `text`        | FK → `languages(code)`                      |
| `created_at`, `updated_at` | `timestamptz` | not null default now()                      |

Créé automatiquement par un trigger `after insert on auth.users` (fonction `handle_new_user()` `security definer`).

### 3.3 `user_roles`

| Colonne                    | Type          | Contraintes                                 |
| -------------------------- | ------------- | ------------------------------------------- |
| `user_id`                  | `uuid`        | PK, FK → `auth.users(id)` on delete cascade |
| `role`                     | `user_role`   | not null default `free`                     |
| `granted_by`               | `uuid`        | FK → `auth.users(id)`                       |
| `created_at`, `updated_at` | `timestamptz` | not null default now()                      |

Un utilisateur = un rôle. Seul un `admin` peut modifier cette table (politique RLS dédiée). Un nouvel inscrit reçoit `free` par défaut.

### 3.4 `categories` et `category_translations`

`categories` : `id uuid PK`, `slug text unique not null`, `icon text`, `color text`, `sort_order smallint not null default 0`, `is_active boolean not null default true`, `created_at`, `updated_at`.

`category_translations` : `category_id uuid FK cascade`, `locale text FK languages`, `name text not null`, `description text`, PK (`category_id`, `locale`).

Seed des 12 catégories (slugs) : `cyberattaques`, `ransomwares`, `phishing`, `vulnerabilites-cve`, `fuites-de-donnees`, `ia-cybersecurite`, `cyber-threat-intelligence`, `soc-blue-team`, `securite-reseaux`, `cloud-security`, `malware`, `securite-entreprises` — avec leurs libellés FR et EN. Les catégories sont gérables depuis l'administration.

### 3.5 `sources`

| Colonne                    | Type          | Contraintes            |
| -------------------------- | ------------- | ---------------------- |
| `id`                       | `uuid`        | PK                     |
| `name`                     | `text`        | not null               |
| `slug`                     | `text`        | unique not null        |
| `kind`                     | `source_kind` | not null               |
| `url`                      | `text`        |                        |
| `feed_url`                 | `text`        |                        |
| `gmail_label`              | `text`        | ex. `CYBER-NEWS`       |
| `reliability`              | `smallint`    | CHECK entre 1 et 5     |
| `is_active`                | `boolean`     | not null default true  |
| `last_fetched_at`          | `timestamptz` |                        |
| `created_at`, `updated_at` | `timestamptz` | not null default now() |

### 3.6 `articles`

| Colonne                     | Type                | Contraintes                                 |
| --------------------------- | ------------------- | ------------------------------------------- |
| `id`                        | `uuid`              | PK                                          |
| `slug`                      | `text`              | unique not null                             |
| `status`                    | `article_status`    | not null default `draft`                    |
| `criticality`               | `criticality_level` | nullable (non évaluée)                      |
| `source_id`                 | `uuid`              | FK → `sources(id)` on delete set null       |
| `source_url`                | `text`              | not null (URL originale)                    |
| `source_name`               | `text`              |                                             |
| `original_locale`           | `text`              | not null, FK → `languages(code)`            |
| `original_title`            | `text`              | not null                                    |
| `original_summary`          | `text`              |                                             |
| `original_content`          | `text`              | extrait court uniquement (droit d'auteur)   |
| `image_url`                 | `text`              | uniquement si licence/autorisation vérifiée |
| `image_credit`              | `text`              |                                             |
| `title`                     | `text`              | not null (titre publié, langue par défaut)  |
| `summary`                   | `text`              | résumé court                                |
| `technical_analysis`        | `text`              | analyse technique                           |
| `deep_analysis`             | `text`              | analyse approfondie                         |
| `potential_impacts`         | `text[]`            | conséquences potentielles                   |
| `affected_audiences`        | `text[]`            | publics concernés                           |
| `defensive_recommendations` | `text[]`            | recommandations défensives                  |
| `references`                | `jsonb`             | `[{title, url, publisher}]`                 |
| `glossary`                  | `jsonb`             | `[{term, definition}]`                      |
| `confirmed_facts`           | `text[]`            | faits confirmés                             |
| `hypotheses`                | `text[]`            | hypothèses explicitement distinctes         |
| `is_featured`               | `boolean`           | not null default false                      |
| `is_premium`                | `boolean`           | not null default false                      |
| `view_count`                | `integer`           | not null default 0                          |
| `published_at`              | `timestamptz`       | requis si `status = published` (CHECK)      |
| `created_by`                | `uuid`              | FK → `auth.users(id)`                       |
| `validated_by`              | `uuid`              | FK → `auth.users(id)` (validation humaine)  |
| `validated_at`              | `timestamptz`       |                                             |
| `created_at`, `updated_at`  | `timestamptz`       | not null default now()                      |

Index : `(status, published_at desc)`, `(criticality, published_at desc)`, `(source_id)`, `(is_featured) where is_featured`, recherche plein texte (colonne générée `tsvector` + index GIN).

### 3.7 `article_translations`

`article_id uuid FK cascade`, `locale text FK languages`, `title text not null`, `summary text`, `technical_analysis text`, `deep_analysis text`, `potential_impacts text[]`, `affected_audiences text[]`, `defensive_recommendations text[]`, `glossary jsonb`, `status translation_status not null default draft`, `translated_by uuid FK auth.users`, `validated_by uuid FK auth.users`, `created_at`, `updated_at`. PK (`article_id`, `locale`). Le contenu original reste dans `articles`.

### 3.8 `article_categories`

`article_id uuid FK cascade`, `category_id uuid FK cascade`, PK (`article_id`, `category_id`), index sur `category_id`.

### 3.9 `ai_analyses`

| Colonne              | Type                 | Contraintes                                                                                    |
| -------------------- | -------------------- | ---------------------------------------------------------------------------------------------- |
| `id`                 | `uuid`               | PK                                                                                             |
| `article_id`         | `uuid`               | FK → `articles(id)` on delete cascade (nullable si l'analyse précède la création de l'article) |
| `ingest_item_id`     | `uuid`               | FK → `ingest_items(id)` on delete set null                                                     |
| `level`              | `ai_analysis_level`  | not null                                                                                       |
| `status`             | `ai_analysis_status` | not null default `pending`                                                                     |
| `content`            | `jsonb`              | sortie structurée validée par Zod                                                              |
| `model`              | `text`               |                                                                                                |
| `prompt_version`     | `text`               | not null                                                                                       |
| `input_tokens`       | `integer`            |                                                                                                |
| `output_tokens`      | `integer`            |                                                                                                |
| `estimated_cost_usd` | `numeric(10,6)`      |                                                                                                |
| `error_message`      | `text`               |                                                                                                |
| `validated_by`       | `uuid`               | FK → `auth.users(id)`                                                                          |
| `validated_at`       | `timestamptz`        |                                                                                                |
| `created_at`         | `timestamptz`        | not null default now()                                                                         |

Index : `(article_id)`, `(status)`, `(created_at desc)`. Alimente le suivi des erreurs IA et des coûts dans l'administration.

### 3.10 `vulnerabilities`

| Colonne                    | Type           | Contraintes                                 |
| -------------------------- | -------------- | ------------------------------------------- |
| `id`                       | `uuid`         | PK                                          |
| `cve_id`                   | `text`         | unique not null, CHECK `^CVE-\d{4}-\d{4,}$` |
| `title`                    | `text`         |                                             |
| `description`              | `text`         | not null (source officielle)                |
| `cvss_score`               | `numeric(3,1)` | CHECK entre 0 et 10 (jamais calculé par IA) |
| `cvss_vector`              | `text`         |                                             |
| `severity`                 | `cve_severity` |                                             |
| `exploited_in_wild`        | `boolean`      | not null default false (source CISA KEV)    |
| `affected_products`        | `jsonb`        | `[{vendor, product, versions}]`             |
| `affected_versions`        | `text[]`       |                                             |
| `remediation`              | `text`         | correctifs disponibles                      |
| `patches`                  | `jsonb`        | `[{vendor, url, version}]`                  |
| `official_sources`         | `jsonb`        | NVD, CISA, éditeur (URL obligatoires)       |
| `published_at`             | `timestamptz`  | date de publication officielle              |
| `last_modified_at`         | `timestamptz`  | dernière mise à jour officielle             |
| `created_at`, `updated_at` | `timestamptz`  | not null default now()                      |

Index : `(published_at desc)`, `(severity, cvss_score desc)`, `(exploited_in_wild) where exploited_in_wild`. **Aucune CVE ni aucun score CVSS n'est inventé** : les données proviennent de NVD, CISA KEV et des avis éditeurs.

### 3.11 `ingest_items` (complément, idempotence)

`id uuid PK`, `source_id uuid FK set null`, `external_id text`, `canonical_url text`, `url_hash text unique not null`, `content_hash text`, `title text`, `excerpt text`, `raw_payload jsonb` (tronqué), `status ingest_status not null default received`, `article_id uuid FK articles set null`, `error_message text`, `attempts smallint not null default 0`, `received_at`, `processed_at`.

### 3.12 `bookmarks`

`user_id uuid FK auth.users cascade`, `article_id uuid FK articles cascade`, `created_at timestamptz default now()`, PK (`user_id`, `article_id`).

### 3.13 `reading_history`

`user_id uuid FK auth.users cascade`, `article_id uuid FK articles cascade`, `read_at timestamptz not null default now()`, `progress smallint CHECK entre 0 et 100`, PK (`user_id`, `article_id`). Index `(user_id, read_at desc)`.

### 3.14 `user_preferences`

`user_id uuid PK FK auth.users cascade`, `locale text FK languages`, `favorite_category_ids uuid[]` (ou table de liaison `user_favorite_categories` avec FK — préféré pour l'intégrité), `email_notifications boolean default true`, `push_notifications boolean default false`, `alert_frequency alert_frequency default weekly`, `updated_at`.

Complément recommandé : `user_favorite_categories (user_id, category_id)` avec PK composite et FK.

### 3.15 `alerts` (complément, alertes personnalisées)

`id uuid PK`, `user_id uuid FK auth.users cascade`, `name text not null`, `keywords text[]`, `category_ids uuid[]`, `min_criticality criticality_level`, `frequency alert_frequency not null default daily`, `is_active boolean not null default true`, `created_at`, `updated_at`.

### 3.16 `subscriptions`

| Colonne                                      | Type                  | Contraintes                                                |
| -------------------------------------------- | --------------------- | ---------------------------------------------------------- |
| `id`                                         | `uuid`                | PK                                                         |
| `user_id`                                    | `uuid`                | unique not null, FK → `auth.users(id)` on delete cascade   |
| `plan`                                       | `text`                | CHECK (`free`, `pro`, `business`), not null default `free` |
| `status`                                     | `subscription_status` | not null default `active`                                  |
| `stripe_customer_id`                         | `text`                | unique                                                     |
| `stripe_subscription_id`                     | `text`                | unique                                                     |
| `stripe_price_id`                            | `text`                |                                                            |
| `current_period_start`, `current_period_end` | `timestamptz`         |                                                            |
| `cancel_at_period_end`                       | `boolean`             | not null default false                                     |
| `created_at`, `updated_at`                   | `timestamptz`         | not null default now()                                     |

Aucune donnée de carte bancaire n'est stockée. Seule la table `subscriptions`, alimentée par le webhook Stripe signé, fait foi pour les restrictions Premium.

### 3.17 `newsletter_subscribers`

`id uuid PK`, `email citext unique not null` (extension `citext`), `locale text FK languages`, `user_id uuid FK auth.users set null`, `status text CHECK (pending, confirmed, unsubscribed) not null default pending`, `confirmation_token text`, `confirmed_at timestamptz`, `unsubscribed_at timestamptz`, `created_at`. Double opt-in obligatoire.

### 3.18 `notifications`

`id uuid PK`, `user_id uuid FK auth.users cascade`, `type notification_type not null`, `title text not null`, `body text`, `link text`, `article_id uuid FK articles set null`, `read_at timestamptz`, `created_at`. Index `(user_id, created_at desc)` et `(user_id) where read_at is null`.

### 3.19 `admin_logs`

`id bigint generated always as identity PK`, `actor_id uuid FK auth.users set null`, `action text not null` (ex. `article.published`, `role.updated`, `source.created`), `entity_type text`, `entity_id text`, `metadata jsonb` (avant/après, sans secret), `ip_hash text`, `created_at timestamptz default now()`. Index `(created_at desc)`, `(actor_id)`, `(entity_type, entity_id)`. Insertion uniquement via fonctions serveur ; lecture réservée aux admins.

### 3.20 `automation_logs`

`id bigint generated always as identity PK`, `run_id text not null`, `workflow_name text not null`, `step text`, `status automation_status not null`, `source_id uuid FK sources set null`, `ingest_item_id uuid FK ingest_items set null`, `article_id uuid FK articles set null`, `message text`, `error_details jsonb`, `duration_ms integer`, `created_at timestamptz default now()`. Index `(created_at desc)`, `(run_id)`, `(status)`.

### 3.21 `article_views` (complément, popularité)

`id bigint generated always as identity PK`, `article_id uuid FK articles cascade`, `viewed_at timestamptz default now()`, `visitor_hash text` (empreinte anonyme, sans IP en clair). Index `(article_id, viewed_at desc)`. Alimente « Articles populaires ».

---

## 4. Relations principales

```text
auth.users 1──1 profiles
auth.users 1──1 user_roles
auth.users 1──1 user_preferences        1──N user_favorite_categories ──N──1 categories
auth.users 1──1 subscriptions
auth.users 1──N bookmarks ──N──1 articles
auth.users 1──N reading_history ──N──1 articles
auth.users 1──N notifications ──0..1── articles
auth.users 1──N alerts
auth.users 1──0..1 newsletter_subscribers

sources 1──N articles
articles N──N categories                  (article_categories)
articles 1──N article_translations
articles 1──N ai_analyses
ingest_items 0..1──1 articles
ingest_items 1──N ai_analyses
languages 1──N (profiles, category_translations, article_translations,
                articles.original_locale, newsletter_subscribers, user_preferences)
```

---

## 5. Politiques RLS (principes)

| Table                                                                                                     | `anon`                                                    | `authenticated`                                          | `admin`                          |
| --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------- | -------------------------------- |
| `articles`                                                                                                | `SELECT` si `status = 'published'`                        | idem + `SELECT` de ses propres brouillons                | tout                             |
| `article_translations`                                                                                    | `SELECT` si traduction `published` ET article `published` | idem                                                     | tout                             |
| `categories`, `category_translations`, `languages`                                                        | `SELECT` (actifs)                                         | `SELECT`                                                 | tout                             |
| `sources`                                                                                                 | `SELECT` (actifs, colonnes non sensibles)                 | idem                                                     | tout                             |
| `vulnerabilities`                                                                                         | `SELECT`                                                  | idem                                                     | tout                             |
| `profiles`                                                                                                | —                                                         | `SELECT`/`UPDATE` de sa propre ligne (colonnes limitées) | tout                             |
| `user_roles`                                                                                              | —                                                         | `SELECT` de sa propre ligne                              | tout                             |
| `bookmarks`, `reading_history`, `user_preferences`, `user_favorite_categories`, `alerts`, `notifications` | —                                                         | CRUD de ses propres lignes (`auth.uid() = user_id`)      | `SELECT`                         |
| `subscriptions`                                                                                           | —                                                         | `SELECT` de sa propre ligne (écriture interdite)         | `SELECT`                         |
| `ai_analyses`                                                                                             | —                                                         | —                                                        | tout                             |
| `admin_logs`, `automation_logs`, `ingest_items`                                                           | —                                                         | —                                                        | `SELECT` (insertion via serveur) |
| `newsletter_subscribers`                                                                                  | `INSERT` contrôlé via fonction `subscribe_newsletter()`   | idem                                                     | `SELECT`/`UPDATE`                |
| `article_views`                                                                                           | `INSERT` via fonction `record_article_view()`             | idem                                                     | `SELECT`                         |

Fonctions utilitaires :

- `public.is_admin()` — `security definer`, `set search_path = ''`, vérifie `user_roles.role = 'admin'` pour `auth.uid()`.
- `public.has_role(role[])` — variante pour les gardes Premium.
- Les politiques d'écriture éditoriale exigent `public.is_admin()`.
- L'accès public ne voit **jamais** un article `pending_review`, `draft`, `rejected` ou `archived` : la validation humaine est ainsi garantie aussi par la base.

Test obligatoire en Phase 3 : pour chaque table, vérifier avec un JWT `anon` et un JWT `authenticated` standard qu'aucune ligne non autorisée n'est accessible.

---

## 6. Sauvegardes et exploitation

- Sauvegardes automatiques Supabase (quotidiennes en plan Pro ; export manuel documenté en plan Free).
- Export logique périodique : `pg_dump` via `npx supabase db dump` (à planifier en Phase 12).
- Migrations appliquées via `npx supabase db push` (distant) ou `npx supabase migration up` (local).
- Toute migration est testée localement avant application.
