# Automatisation n8n — CyberBrief AI (Phase 6)

Ce dossier versionne les workflows n8n exportés. Aucun secret n'y est stocké : le secret HMAC et les URL sont fournis par l'environnement n8n / l'application.

## 1. Contrat des webhooks

| Route                                  | Rôle                                                                  | Corps maximal |
| -------------------------------------- | --------------------------------------------------------------------- | ------------- |
| `POST /api/v1/automation/ingest`       | Ingestion normalisée + déduplication + analyse IA                     | 128 Ko        |
| `POST /api/v1/automation/logs`         | Journal d'étape ou d'erreur dans `automation_logs`                    | 32 Ko         |
| `POST /api/v1/automation/alert-emails` | Envoi des notifications, des e-mails d'alerte dus et de la newsletter | 1 Ko          |

Les trois routes exigent les en-têtes suivants :

- `X-CyberBrief-Timestamp` : horodatage Unix en **secondes** (tolérance anti-rejeu : ±300 s) ;
- `X-CyberBrief-Signature` : HMAC SHA-256 **hexadécimal** de `${timestamp}.${corpsBrut}` avec `AUTOMATION_WEBHOOK_SECRET` (le préfixe `sha256=` est accepté).

Le corps brut doit être envoyé **exactement** tel qu'il a été signé (pas de re-sérialisation JSON entre la signature et l'envoi). Une signature absente, invalide ou expirée renvoie `401 unauthorized` sans lire le JSON.

### Réponses de `/api/v1/automation/ingest`

| HTTP | `data.status` / erreur | Signification                                                               |
| ---- | ---------------------- | --------------------------------------------------------------------------- |
| 200  | `processed`            | Analyse réussie (ou cache) ; l'article éventuel est en `pending_review`     |
| 200  | `duplicate`            | `url_hash` déjà connu (idempotence) : renvoie `ingestItemId` et `articleId` |
| 200  | `failed`               | Analyse impossible (validation, coût, IA) ; `ingest_items.status = failed`  |
| 400  | `validation_error`     | Schéma invalide, source inconnue/inactive ou URL refusée (anti-SSRF)        |
| 401  | `unauthorized`         | Signature ou horodatage invalide                                            |
| 413  | `payload_too_large`    | Corps au-delà de 128 Ko                                                     |
| 503  | `service_unavailable`  | Secret, base ou fournisseur IA indisponible                                 |

Un élément `failed` peut être rejoué avec la même charge utile : la ligne `ingest_items` est reprise (`attempts` incrémenté) et l'analyse relancée. Il en va de même pour un élément resté en `processing` plus de 15 minutes (traitement interrompu) ; avant ce délai, la réponse est `duplicate`.

## 2. Prérequis côté application

1. Renseigner `AUTOMATION_WEBHOOK_SECRET` dans `.env.local` (et dans les variables Vercel en Phase 12). Générer avec `openssl rand -hex 32`.
2. Créer au moins une source active dans **Administration → Sources**, ou en SQL (exemple pour le CERT-FR) :

```sql
insert into public.sources (name, slug, kind, url, feed_url, reliability, is_active)
values (
  'CERT-FR',
  'cert-fr',
  'official',
  'https://www.cert.ssi.gouv.fr/',
  'https://www.cert.ssi.gouv.fr/feed/',
  5,
  true
)
on conflict (slug) do nothing;
```

3. Vérifier la configuration IA (`AI_PROVIDER=ollama` + Ollama local, ou `AI_PROVIDER=openai` + clé). Sans configuration, le webhook crée la ligne d'ingestion puis renvoie `503` (élément en `failed`, rejouable).

## 3. Prérequis côté n8n

Le nœud Code utilise le module intégré `crypto` et lit deux variables d'environnement. En Docker, autoriser ces accès :

```yaml
environment:
  - NODE_FUNCTION_ALLOW_BUILTIN=crypto
  - N8N_BLOCK_ENV_ACCESS_IN_NODE=false
  - AUTOMATION_WEBHOOK_SECRET=<même secret que l'application>
  - CYBERBRIEF_APP_URL=http://host.docker.internal:3000
  - CYBERBRIEF_SOURCE_SLUG=cert-fr
```

> `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` autorise les nœuds Code à lire `$env`. Ne l'activez que sur une instance n8n maîtrisée ; ne versionnez jamais le secret dans un workflow.

## 4. Workflow fourni

[`cyberbrief-rss-to-ingest.json`](cyberbrief-rss-to-ingest.json) : planification toutes les 30 minutes → lecture d'un flux RSS → normalisation + signature HMAC → `POST /api/v1/automation/ingest` → résumé signé envoyé à `POST /api/v1/automation/logs`. Il est livré **inactif** (`active: false`).

1. Importer le JSON dans n8n (**Workflows → Import from File**).
2. Adapter l'URL du flux RSS (CERT-FR par défaut) et, si besoin, le `sourceSlug`, `originalLocale`, `kind` et `analysisLevel` dans le nœud « Normaliser et signer (HMAC) ».
3. Exécuter manuellement sur un élément pour vérifier la réponse `200` et l'apparition de l'article en `pending_review` (visible en base/admin, jamais publié).
4. Activer le workflow une fois le test concluant.

Chaque exécution envoie un journal, visible dans **Administration → Suivi → Journaux n8n**. Un élément refusé n'interrompt pas les autres : il est compté comme échec dans ce journal. Une panne du flux RSS lui-même arrête le workflow avant l'envoi : elle se voit dans l'historique d'exécutions de n8n et par la date de dernière réception de la source.

Si vous aviez importé une version antérieure, réimportez le fichier puis reportez vos réglages.

### E-mails d'alerte et newsletter

[`cyberbrief-alert-emails.json`](cyberbrief-alert-emails.json) : toutes les 15 minutes, appel signé de `POST /api/v1/automation/alert-emails`. Le site décide lui-même des notifications et des e-mails dus ; mêmes variables d'environnement, aucun réglage. Livré **inactif**. Tant que ni Resend ni les clés de notification ne sont configurés, le site répond `503`.

### Variantes Gmail / NVD / CISA KEV

- **Gmail (label `CYBER-NEWS`)** : remplacer le déclencheur et le nœud RSS par **Gmail Trigger** (label `CYBER-NEWS`, compte dédié) + **Gmail** (récupération du corps), puis normaliser `{ sourceSlug, externalId: messageId, url, title, excerpt, publishedAt, originalLocale, kind }`. Un champ `content` court (≤ 60 000 caractères, extrait seulement) peut être ajouté au corps pour alimenter l'analyse ; ne transmettez jamais un message intégral (droit d'auteur).
- **NVD / CISA KEV** : appeler l'API publique, mapper `cveIds` (format `CVE-AAAA-NNNN`), `kind: "vulnerability"` et `analysisLevel: "technical_analysis"`.

### Journalisation d'exécution (`/api/v1/automation/logs`)

Exemple de charge utile signée de la même manière :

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
  "durationMs": 1234
}
```

`status` accepte `running`, `success`, `partial`, `failed`. `sourceSlug`, `ingestItemId` et `articleId` sont optionnels ; lorsqu'ils sont fournis, ils doivent référencer des lignes existantes (UUID pour les deux derniers). Une réponse `201` renvoie `{ "data": { "id": 42 } }`.

### Exemple de calcul de signature (Node.js)

```js
const crypto = require("crypto");
const timestamp = String(Math.floor(Date.now() / 1000));
const rawBody = JSON.stringify(payload);
const signature = crypto
  .createHmac("sha256", process.env.AUTOMATION_WEBHOOK_SECRET)
  .update(`${timestamp}.${rawBody}`)
  .digest("hex");

await fetch(`${process.env.CYBERBRIEF_APP_URL}/api/v1/automation/ingest`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-CyberBrief-Timestamp": timestamp,
    "X-CyberBrief-Signature": signature,
  },
  body: rawBody,
});
```

## 5. Sécurité et limites

- Les webhooks ne publient jamais d'article : la couche IA crée uniquement des articles `pending_review` (validation humaine en Phase 7).
- L'URL source est revalidée côté serveur (HTTPS, port 443, hôtes internes bloqués, résolution DNS puis refus des adresses privées/réservées, redirections revalidées limitées à 3, timeout 8 s, corps borné).
- Les charges utiles sont validées strictement (aucun champ inconnu) et le corps est borné avant lecture.
- En mode Ollama local, le serveur Ollama doit rester sur la boucle locale ; n8n n'appelle que l'application Next.js.
