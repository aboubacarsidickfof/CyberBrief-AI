# API — CyberBrief AI

API JSON versionnée sous `/api/v1`, destinée à n8n, aux intégrations et à la future application mobile (React Native / Expo). L'interface web utilise principalement les Server Components et Server Actions ; l'API est réservée aux flux externes.

> **Statut : un seul endpoint JSON est implémenté (Phases 1–3) : `GET /api/v1/health`.** La Phase 3 n'a ajouté aucun endpoint `/api/v1` : l'authentification passe par des Server Actions et le callback de navigation `/{locale}/auth/callback` (voir [ARCHITECTURE.md](ARCHITECTURE.md) § 5). Les autres endpoints ci-dessous sont planifiés et documentés à titre de contrat cible.

---

## 1. Conventions

| Sujet                                 | Convention                                                                                                                                      |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Préfixe                               | `/api/v1` (versionnement par URL)                                                                                                               |
| Format                                | JSON UTF-8 (`Content-Type: application/json`)                                                                                                   |
| Dates                                 | ISO 8601 UTC (`2026-12-16T22:46:00.930Z`)                                                                                                       |
| Authentification utilisateur / mobile | `Authorization: Bearer <access_token>` (JWT Supabase), vérifié côté serveur                                                                     |
| Authentification machine (n8n)        | En-têtes `X-CyberBrief-Timestamp` + `X-CyberBrief-Signature` (HMAC SHA-256 du corps brut et de l'horodatage), tolérance anti-rejeu de 5 minutes |
| Erreurs                               | `{ "error": { "code": "…", "message": "…", "details": … } }`                                                                                    |
| Rate limiting                         | Par IP / par jeton sur les routes exposées (Phase 11)                                                                                           |
| Cache                                 | `Cache-Control: no-store` par défaut pour les réponses personnalisées                                                                           |

Codes d'erreur prévus : `400 validation_error`, `401 unauthorized`, `403 forbidden`, `404 not_found`, `409 duplicate`, `413 payload_too_large`, `429 rate_limited`, `500 internal_error`.

---

## 2. Endpoint implémenté

### `GET /api/v1/health`

Sonde de disponibilité, sans authentification, exécutée à chaque requête (`await connection()`, `Cache-Control: no-store`). Ne dépend d'aucun service externe. La `version` reflète celle de `package.json`.

**Réponse `200 OK`**

```json
{
  "status": "ok",
  "service": "CyberBrief AI",
  "version": "0.3.0",
  "timestamp": "2026-12-16T22:46:00.930Z"
}
```

---

## 3. Endpoints planifiés (contrat cible)

### Public / lecture (Phase 4 — tables et RLS déjà en place)

| Méthode | Route                            | Description                                                                                                        | Accès                                                                 |
| ------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `GET`   | `/api/v1/articles`               | Liste paginée : `?locale=fr&category=ransomwares&criticality=critical&from=…&to=…&q=…&sort=recent&page=1&limit=20` | Articles `published` uniquement ; résumés selon le plan               |
| `GET`   | `/api/v1/articles/:slug`         | Article localisé + traductions disponibles                                                                         | `published` uniquement ; analyses approfondies réservées Pro/Business |
| `GET`   | `/api/v1/categories`             | Catégories actives et traduites                                                                                    | Public                                                                |
| `GET`   | `/api/v1/vulnerabilities`        | Liste filtrable (`severity`, `exploited_in_wild`, `product`, `from`, `to`)                                         | Public                                                                |
| `GET`   | `/api/v1/vulnerabilities/:cveId` | Fiche CVE (NVD, CISA, éditeur)                                                                                     | Public                                                                |

### Authentification (implémentée hors `/api/v1` en Phase 3)

L'authentification n'expose pas d'endpoint JSON : elle repose sur des Server Actions (`signUpAction`, `loginAction`, `forgotPasswordAction`, `resetPasswordAction`, `signOutAction`) et sur le Route Handler de navigation `GET /{locale}/auth/callback` (échange PKCE `code` ou vérification `token_hash` + `type`, redirection `307` avec `Cache-Control: no-store`). Les cookies de session sont `httpOnly`, `SameSite=Lax`, `Secure` en HTTPS. Voir [ARCHITECTURE.md](ARCHITECTURE.md) § 5.

### Utilisateur authentifié (Phase 8)

| Méthode                   | Route                                                                     | Description                                                      |
| ------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `GET` / `POST` / `DELETE` | `/api/v1/me/bookmarks`                                                    | Lister, ajouter, retirer un article sauvegardé                   |
| `GET` / `PUT`             | `/api/v1/me/preferences`                                                  | Lire / mettre à jour langue, catégories favorites, notifications |
| `GET`                     | `/api/v1/me/alerts` — `POST` / `PATCH` / `DELETE` `/api/v1/me/alerts/:id` | Gérer les alertes personnalisées (Pro/Business)                  |
| `GET`                     | `/api/v1/me/notifications`                                                | Notifications, `?unread=true`                                    |

### Automatisation (Phase 6, HMAC obligatoire)

| Méthode | Route                       | Description                                                                                                                                                                                                                                                                            |
| ------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST`  | `/api/v1/automation/ingest` | Réception d'un élément normalisé (email Gmail, RSS, CVE). Vérifie HMAC, valide le schéma Zod, vérifie l'URL (anti-SSRF), déduplique, crée `ingest_items` + `articles` en `pending_review`, déclenche l'analyse IA. Idempotent via `url_hash` (`409 duplicate` ou réponse idempotente). |
| `POST`  | `/api/v1/automation/logs`   | Enregistre une étape ou une erreur d'exécution n8n dans `automation_logs`                                                                                                                                                                                                              |

Corps d'ingestion (indicatif) :

```json
{
  "sourceSlug": "cert-fr",
  "externalId": "…",
  "url": "https://…",
  "title": "…",
  "excerpt": "…",
  "publishedAt": "2026-12-16T08:00:00Z",
  "originalLocale": "fr",
  "kind": "advisory",
  "cveIds": ["CVE-2026-0000"]
}
```

### Paiements (Phase 9)

| Méthode | Route                      | Description                                                                               |
| ------- | -------------------------- | ----------------------------------------------------------------------------------------- |
| `POST`  | `/api/v1/stripe/webhook`   | Webhook Stripe à signature vérifiée (`STRIPE_WEBHOOK_SECRET`), met à jour `subscriptions` |
| `POST`  | `/api/v1/billing/checkout` | Crée une session Stripe Checkout pour l'utilisateur authentifié                           |
| `POST`  | `/api/v1/billing/portal`   | Ouvre le Customer Portal Stripe                                                           |

### Newsletter (Phase 4/6)

| Méthode | Route                            | Description                    |
| ------- | -------------------------------- | ------------------------------ |
| `POST`  | `/api/v1/newsletter/subscribe`   | Inscription avec double opt-in |
| `GET`   | `/api/v1/newsletter/confirm`     | Confirmation par jeton         |
| `GET`   | `/api/v1/newsletter/unsubscribe` | Désinscription par jeton       |

---

## 4. Sécurité des routes API

- Toute route non publique vérifie la session / le jeton **dans le handler** (le proxy n'est jamais l'unique barrière). Le DAL `getCurrentUser()` (`src/lib/auth/dal.ts`) centralise la vérification des jetons via `getClaims()`.
- Toute entrée est validée par Zod ; les tailles de corps sont limitées.
- Les réponses ne contiennent jamais de secret, de champ interne (`validated_by`, `admin_logs`) ni de contenu non publié.
- Les erreurs internes sont journalisées côté serveur et renvoyées génériquement au client.
- `/api/v1/health` est le seul endpoint actif et ne divulgue aucune donnée sensible.
