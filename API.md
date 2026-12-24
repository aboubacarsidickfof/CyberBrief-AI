# API — CyberBrief AI

API JSON versionnée sous `/api/v1`, destinée à n8n, aux intégrations et à la future application mobile (React Native / Expo). L'interface web utilise principalement les Server Components et Server Actions ; l'API est réservée aux flux externes.

> **Statut : Phases 1 à 6 livrées.** Sont implémentés `GET /api/v1/health`, les endpoints publics de lecture du centre de contenu (`/api/v1/articles`, `/api/v1/articles/:slug`, `/api/v1/categories`, `/api/v1/vulnerabilities`, `/api/v1/vulnerabilities/:cveId`) et les webhooks d'automatisation signés HMAC (`POST /api/v1/automation/ingest`, `POST /api/v1/automation/logs`). Les autres endpoints ci-dessous sont planifiés et documentés à titre de contrat cible.

---

## 1. Conventions

| Sujet                                 | Convention                                                                                                                                                                                                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Préfixe                               | `/api/v1` (versionnement par URL)                                                                                                                                                                                                                                              |
| Format                                | JSON UTF-8 (`Content-Type: application/json`)                                                                                                                                                                                                                                  |
| Dates                                 | ISO 8601 UTC (`2026-12-16T22:46:00.930Z`)                                                                                                                                                                                                                                      |
| Authentification utilisateur / mobile | Lecture publique sans jeton. Pour les rôles Pro/Business/Admin, la session Supabase (cookies) est lue côté serveur afin de débloquer l'analyse approfondie et la visibilité Premium. Le flux `Authorization: Bearer <access_token>` reste planifié pour le futur client mobile |
| Authentification machine (n8n)        | En-têtes `X-CyberBrief-Timestamp` (Unix secondes) + `X-CyberBrief-Signature` (HMAC SHA-256 hexadécimal de `${timestamp}.${corps brut}`, préfixe `sha256=` accepté), tolérance anti-rejeu de 5 minutes — **implémenté (Phase 6)**                                               |
| Enveloppe de succès                   | Liste : `{ "data": [...], "pagination": { "page", "limit", "total", "totalPages" }, "meta"?: { … } }` — Détail / catégories : `{ "data": …, "meta"?: { … } }`                                                                                                                  |
| Erreurs                               | `{ "error": { "code": "…", "message": "…", "details"?: … } }`                                                                                                                                                                                                                  |
| Rate limiting                         | Par IP / par jeton sur les routes exposées (Phase 11)                                                                                                                                                                                                                          |
| Cache                                 | `Cache-Control: no-store` sur toutes les réponses `/api/v1` (les réponses peuvent dépendre de la session)                                                                                                                                                                      |

Codes d'erreur utilisés : `400 validation_error`, `401 unauthorized`, `404 not_found`, `413 payload_too_large`, `503 service_unavailable`. Codes prévus pour les phases suivantes : `403 forbidden`, `409 duplicate`, `429 rate_limited`, `500 internal_error`.

---

## 2. Endpoints implémentés

### `GET /api/v1/health`

Sonde de disponibilité, sans authentification, exécutée à chaque requête (`await connection()`, `Cache-Control: no-store`). Ne dépend d'aucun service externe. La `version` reflète celle de `package.json`.

**Réponse `200 OK`**

```json
{
  "status": "ok",
  "service": "CyberBrief AI",
  "version": "0.6.0",
  "timestamp": "2026-12-16T22:46:00.930Z"
}
```

### `POST /api/v1/automation/ingest`

Webhook signé destiné à n8n (workflow versionné dans `automation/n8n/`). Reçoit un élément normalisé, le valide strictement, vérifie l'URL source (anti-SSRF), déduplique par `url_hash`, crée/mets à jour `ingest_items` et déclenche l'analyse IA. L'article éventuellement créé reste **`pending_review`** (aucune publication automatique). `maxDuration = 60`, `await connection()`, `Cache-Control: no-store`.

**En-têtes obligatoires**

| En-tête                  | Valeur                                                                                                                                    |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `Content-Type`           | `application/json`                                                                                                                        |
| `X-CyberBrief-Timestamp` | Horodatage Unix en secondes ; tolérance anti-rejeu ±300 s                                                                                 |
| `X-CyberBrief-Signature` | HMAC SHA-256 hexadécimal de `${timestamp}.${corps brut}` avec `AUTOMATION_WEBHOOK_SECRET` (préfixe `sha256=` accepté, casse indifférente) |

La signature porte sur le corps brut **exactement** envoyé (sans re-sérialisation). Corps maximal : 128 Ko (`413 payload_too_large`). Signature, horodatage ou secret/client invalide : `401 unauthorized` avant parsing JSON.

**Corps de la requête** (champs inconnus refusés)

| Champ            | Type / contraintes                                                         | Défaut                                                                               |
| ---------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `sourceSlug`     | requis, slug (`^[a-z0-9]+(?:-[a-z0-9]+)*$`, 80 max), source active requise | —                                                                                    |
| `url`            | requis, URL `https://` sans identifiants intégrés (2048 max)               | —                                                                                    |
| `title`          | requis, 1–500 caractères                                                   | —                                                                                    |
| `originalLocale` | requis, `fr` \| `en`                                                       | —                                                                                    |
| `externalId`     | optionnel, 1–300 caractères                                                | `null`                                                                               |
| `excerpt`        | optionnel, 5000 caractères max                                             | `null`                                                                               |
| `content`        | optionnel, 60 000 caractères max (extrait, pas de republication intégrale) | `null`                                                                               |
| `publishedAt`    | optionnel, date ISO 8601 avec fuseau                                       | `null`                                                                               |
| `kind`           | optionnel, `advisory` \| `news` \| `vulnerability` \| `report` \| `other`  | `news`                                                                               |
| `cveIds`         | optionnel, tableau de `CVE-AAAA-NNNN` (10 max)                             | `[]`                                                                                 |
| `analysisLevel`  | optionnel, `quick_summary` \| `technical_analysis` \| `deep_analysis`      | `technical_analysis` pour `advisory`/`vulnerability`/`report`, sinon `quick_summary` |

`deep_analysis` n'est utilisé que s'il est explicitement demandé. Le niveau retenu est décidé côté serveur.

**Réponses `200 OK`** (selon `data.status`)

- `processed` : analyse réussie ou servie par le cache.
- `duplicate` : `url_hash` déjà connu (idempotence, rejeu sans nouvelle analyse).
- `failed` : analyse impossibles (sortie IA non conforme, plafond mensuel, configuration) ; la ligne `ingest_items` passe en `failed`, rejouable avec la même charge utile (`attempts` incrémenté).

```json
{
  "data": {
    "status": "processed",
    "ingestItemId": "…",
    "articleId": "…",
    "analysisId": "…",
    "cached": false,
    "slug": "…",
    "estimatedCostUsd": 0.0123
  }
}
```

```json
{
  "data": {
    "status": "duplicate",
    "ingestItemId": "…",
    "ingestStatus": "processed",
    "articleId": "…"
  }
}
```

```json
{
  "data": {
    "status": "failed",
    "ingestItemId": "…",
    "error": "Plafond mensuel d'analyse atteint (25 / 25 USD).",
    "analysisId": null
  }
}
```

- `400 validation_error` : schéma invalide (`details: [{ path, message }]`), source inconnue/inactive (`path: "sourceSlug"`) ou URL refusée par l'anti-SSRF (`path: "url"`).
- `401 unauthorized` : signature absente, invalide ou horodatage hors tolérance.
- `413 payload_too_large` : corps supérieur à 128 Ko.
- `503 service_unavailable` : `AUTOMATION_WEBHOOK_SECRET`, dépôt Supabase ou fournisseur IA indisponible (rejouable par n8n).

### `POST /api/v1/automation/alert-emails`

Envoie les notifications sur les appareils, les e-mails d'alerte dus, puis la newsletter du jeudi. Appelé par n8n toutes les 15 minutes, avec les mêmes en-têtes HMAC ; corps `{}`, ignoré, 1 Ko au plus.

- `200` : `{ "data": { "push": { "sent": 2, "rejected": 0, "postponed": 0 }, "alerts": { "sent": 3, "rejected": 0, "postponed": 0 }, "newsletter": { … } } }`, avec `reason` si un envoi a échoué. `newsletter` vaut `null` si des alertes ont été reportées : elles passent d'abord. `push` vaut `null` sans clés de notification, `alerts` et `newsletter` sans Resend. Les e-mails reportés repartent à un prochain appel.
- `401 unauthorized` : signature ou horodatage invalide.
- `503 service_unavailable` : secret ou base non configuré ou indisponible, ou ni Resend ni clés de notification.

### `/api/v1/email/unsubscribe?token=…&lang=fr|en`

Adresse de l'en-tête `List-Unsubscribe` (RFC 8058). `POST` désinscrit et répond `200` sans contenu (`503` si la base est indisponible) ; `GET` redirige vers la page de confirmation.

### `GET /api/v1/language?lang=fr|en`

Repli du sélecteur de langue avant l'hydratation ou sans JavaScript. Redirige (`307`) vers la page équivalente à celle de l'en-tête `Referer`, paramètres compris, ou vers l'accueil si elle est inconnue. La redirection est toujours relative au site.

### `POST /api/v1/automation/logs`

Enregistre une étape ou une erreur d'exécution n8n dans `automation_logs` (écriture `service_role` uniquement). Mêmes en-têtes HMAC que l'ingestion ; corps maximal 32 Ko ; `Cache-Control: no-store`.

```json
{
  "runId": "run-20261218-001",
  "workflowName": "cyberbrief-rss",
  "step": "ingest",
  "status": "success",
  "sourceSlug": "cert-fr",
  "ingestItemId": null,
  "articleId": null,
  "message": "Élément traité",
  "errorDetails": null,
  "durationMs": 1234
}
```

| Champ          | Type / contraintes                                      |
| -------------- | ------------------------------------------------------- |
| `runId`        | requis, 1–120 caractères                                |
| `workflowName` | requis, 1–120 caractères                                |
| `status`       | requis, `running` \| `success` \| `partial` \| `failed` |
| `step`         | optionnel, 160 caractères max                           |
| `sourceSlug`   | optionnel, slug d'une source existante                  |
| `ingestItemId` | optionnel, UUID d'un `ingest_items` existant            |
| `articleId`    | optionnel, UUID d'un article existant                   |
| `message`      | optionnel, 2000 caractères max                          |
| `errorDetails` | optionnel, objet JSON                                   |
| `durationMs`   | optionnel, entier 0 à 86 400 000                        |

**Réponse `201 Created`** : `{ "data": { "id": 42 } }`.

- `400 validation_error` : schéma invalide ou référence (`sourceSlug`, `ingestItemId`, `articleId`) inexistante.
- `401 unauthorized`, `413 payload_too_large`, `503 service_unavailable` : mêmes règles que l'ingestion.

### `GET /api/v1/articles`

Liste paginée des **articles publiés** (`status = 'published'`), localisés dans la langue demandée. Les lignes sont filtrées par la RLS selon la session courante (un article Premium n'est visible que pour les rôles autorisés). La recherche `q` combine le plein texte `search_vector` et les correspondances dans les traductions publiées (titre et résumé) de la locale demandée.

| Paramètre     | Type / valeurs                                    | Défaut   | Règles                                                              |
| ------------- | ------------------------------------------------- | -------- | ------------------------------------------------------------------- |
| `locale`      | `fr` \| `en`                                      | `fr`     | —                                                                   |
| `category`    | slug de catégorie (`^[a-z0-9]+(?:-[a-z0-9]+)*$`)  | —        | 400 `validation_error` si invalide                                  |
| `criticality` | `low` \| `medium` \| `high` \| `critical`         | —        | —                                                                   |
| `q`           | texte                                             | —        | 120 caractères maximum, normalisé (espaces/contrôles)               |
| `sort`        | `recent` \| `oldest`                              | `recent` | tri sur `published_at` puis `id`                                    |
| `from` / `to` | date ISO `YYYY-MM-DD` ou datetime ISO avec fuseau | —        | date seule interprétée en UTC (début / fin de journée), `from ≤ to` |
| `page`        | entier                                            | `1`      | 1 à 10000                                                           |
| `limit`       | entier                                            | `20`     | 1 à 50                                                              |

**Réponse `200 OK`**

```json
{
  "data": [
    {
      "id": "…",
      "slug": "…",
      "path": "/fr/actualites/…",
      "title": "…",
      "summary": "…",
      "criticality": "high",
      "isFeatured": false,
      "isPremium": false,
      "originalLocale": "fr",
      "contentLocale": "fr",
      "isFallback": false,
      "imageUrl": null,
      "source": { "name": "…", "url": "https://…" },
      "categories": [{ "slug": "…", "name": "…", "icon": "…" }],
      "publishedAt": "2026-12-16T08:00:00+00:00"
    }
  ],
  "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 },
  "meta": { "locale": "fr" }
}
```

### `GET /api/v1/articles/:slug`

Fiche complète d'un article publié dans la langue demandée (`?locale=fr|en`, défaut `fr`). Si la traduction publiée n'existe pas, le texte français de l'article est renvoyé avec `isFallback: true` et `contentLocale: "fr"` (`originalLocale` est la langue de la source). `availableLocales` liste les langues disponibles (langue originale + traductions publiées). `contentLocale` vaut toujours `fr` ou `en` et le contenu localisé est prioritaire pour l'affichage.

L'analyse approfondie (`deepAnalysis`) n'est renvoyée que pour les rôles **Pro, Business et Admin** (session Supabase lue côté serveur) ; pour les autres, `deepAnalysis` vaut `null` et `deepAnalysisLocked` vaut `true` lorsqu'une analyse existe. Les champs internes (`validated_by`, `search_vector`, etc.) ne sont jamais exposés.

**Réponse `200 OK`** : `{ "data": { …mêmes champs que la liste…, "technicalAnalysis", "deepAnalysis", "deepAnalysisLocked", "confirmedFacts", "hypotheses", "potentialImpacts", "affectedAudiences", "defensiveRecommendations", "glossary", "references", "readingMinutes", "publishedAt", "updatedAt", "imageCredit", "availableLocales" }, "meta": { "locale": "fr" } }`.

- `404 not_found` : slug invalide, article inexistant, non publié ou masqué par la RLS.
- `400 validation_error` : `locale` invalide.
- `503 service_unavailable` : base indisponible.

### `GET /api/v1/categories`

Catégories éditoriales actives (`is_active = true`), triées par `sort_order`, traduites dans la langue demandée (`?locale=fr|en`, défaut `fr`). Pas de pagination.

**Réponse `200 OK`**

```json
{
  "data": [
    {
      "slug": "vulnerabilities",
      "name": "Vulnérabilités",
      "icon": "Bug",
      "color": null,
      "description": "…"
    }
  ],
  "meta": { "locale": "fr" }
}
```

### `GET /api/v1/vulnerabilities`

Liste paginée des vulnérabilités enregistrées dans `public.vulnerabilities` (lecture publique via la RLS, écriture réservée aux administrateurs).

| Paramètre           | Type / valeurs                                      | Défaut   | Règles                                                               |
| ------------------- | --------------------------------------------------- | -------- | -------------------------------------------------------------------- |
| `severity`          | `none` \| `low` \| `medium` \| `high` \| `critical` | —        | —                                                                    |
| `exploited_in_wild` | `true` \| `false`                                   | —        | —                                                                    |
| `product`           | texte                                               | —        | 80 caractères maximum, recherche plein texte sur `affected_products` |
| `sort`              | `recent` \| `oldest`                                | `recent` | tri sur `published_at` puis `cve_id`                                 |
| `from` / `to`       | date ISO ou datetime ISO avec fuseau                | —        | même règles que `/api/v1/articles`                                   |
| `page`              | entier                                              | `1`      | 1 à 10000                                                            |
| `limit`             | entier                                              | `20`     | 1 à 50                                                               |

**Réponse `200 OK`** : `{ "data": [ { "cveId", "title", "description", "cvssScore", "severity", "exploitedInWild", "publishedAt", "lastModifiedAt" } ], "pagination": { "page", "limit", "total", "totalPages" } }`.

### `GET /api/v1/vulnerabilities/:cveId`

Fiche complète d'une vulnérabilité enregistrée. L'identifiant CVE est normalisé en majuscules ; un format invalide ou une CVE absente renvoie `404 not_found`.

**Réponse `200 OK`** : `{ "data": { …résumé…, "cvssVector", "affectedProducts", "affectedVersions", "remediation", "patches", "officialSources", "updatedAt" } }` où `patches` et `officialSources` sont des listes `{ "label", "url" }`.

### Erreurs communes

Toutes les réponses d'erreur suivent `{ "error": { "code", "message", "details"? } }` avec `Cache-Control: no-store` :

- `400 validation_error` : paramètre ou corps invalide, avec `details: [{ "path", "message" }]` ;
- `401 unauthorized` : webhook d'automatisation sans signature valide ou horodatage hors tolérance ;
- `404 not_found` : slug invalide, article inexistant, non publié ou masqué par la RLS (pour les vulnérabilités : CVE invalide ou absente).
- `413 payload_too_large` : corps de webhook au-delà de la limite autorisée ;
- `503 service_unavailable` : configuration Supabase/secret absente ou base momentanément indisponible (détail interne non divulgué).

## 3. Endpoints planifiés (contrat cible)

### Authentification (implémentée hors `/api/v1` en Phase 3)

L'authentification n'expose pas d'endpoint JSON : elle repose sur des Server Actions (`signUpAction`, `loginAction`, `forgotPasswordAction`, `resetPasswordAction`, `signOutAction`) et sur le Route Handler de navigation `GET /{locale}/auth/callback` (échange PKCE `code` ou vérification `token_hash` + `type`, redirection `307` avec `Cache-Control: no-store`). Les cookies de session sont `httpOnly`, `SameSite=Lax`, `Secure` en HTTPS. Voir [ARCHITECTURE.md](ARCHITECTURE.md) § 5.

### Utilisateur authentifié (Phase 8)

| Méthode                   | Route                                                                     | Description                                                      |
| ------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `GET` / `POST` / `DELETE` | `/api/v1/me/bookmarks`                                                    | Lister, ajouter, retirer un article sauvegardé                   |
| `GET` / `PUT`             | `/api/v1/me/preferences`                                                  | Lire / mettre à jour langue, catégories favorites, notifications |
| `GET`                     | `/api/v1/me/alerts` — `POST` / `PATCH` / `DELETE` `/api/v1/me/alerts/:id` | Gérer les alertes personnalisées (3 en gratuit, 20 sinon)        |
| `GET`                     | `/api/v1/me/notifications`                                                | Notifications, `?unread=true`                                    |

### Paiements (Phase 9)

| Méthode | Route                    | Description                                                                                                                                     |
| ------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST`  | `/api/v1/stripe/webhook` | **Livré.** Message signé par Stripe : `200` traité ou ignoré, `401` signature refusée, `413` trop volumineux, `503` non configuré ou à renvoyer |

Le paiement et l'espace client Stripe s'ouvrent par des Server Actions (`subscribeAction`, `openPortalAction`), sans endpoint JSON.

### Newsletter

Inscription et confirmation passent par des Server Actions (`subscribeAction`, `confirmAction`), sans endpoint JSON. La désinscription utilise `/api/v1/email/unsubscribe` avec `list=newsletter`. L'envoi est fait par `/api/v1/automation/alert-emails`.

---

## 4. Sécurité des routes API

- Toute route non publique vérifie la session / le jeton **dans le handler** (le proxy n'est jamais l'unique barrière). Le DAL `getCurrentUser()` (`src/lib/auth/dal.ts`) centralise la vérification des jetons via `getClaims()`. Les webhooks `/api/v1/automation/*` exigent une signature HMAC-SHA256 et un horodatage dans une fenêtre de 5 minutes, comparés à temps constant avant tout parsing.
- Toute entrée est validée par Zod ; les tailles de corps sont limitées (128 Ko pour l'ingestion, 32 Ko pour les journaux) et les URL sources subissent une vérification anti-SSRF côté serveur (HTTPS uniquement, DNS public, redirections revalidées, timeout, taille de réponse bornée).
- Les réponses ne contiennent jamais de secret, de champ interne (`validated_by`, `admin_logs`) ni de contenu non publié.
- Les erreurs internes sont journalisées côté serveur et renvoyées génériquement au client.
- `/api/v1/health`, les cinq endpoints de lecture publique et les deux webhooks d'automatisation sont actifs ; ils ne divulguent aucune donnée sensible (ni clé, ni colonne interne, ni contenu non publié). Toutes les réponses portent `Cache-Control: no-store`.
- Les requêtes de contenu filtrent explicitement `status = 'published'` en plus de la RLS ; les articles Premium et l'analyse approfondie restent contrôlés par la RLS et le rôle serveur.
- Les paramètres d'URL de l'API sont validés strictement par Zod (`src/lib/validation/content.ts`) avant toute requête base ; les valeurs invalides renvoient `400 validation_error` sans atteindre PostgreSQL.
- Les erreurs de requête sont journalisées côté serveur (code uniquement) et renvoyées génériquement (`503 service_unavailable`).
