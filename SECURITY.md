# Sécurité — CyberBrief AI

La sécurité est une priorité absolue. Ce document distingue ce qui est **en place (Phases 1–2)** de ce qui est **planifié** pour les phases suivantes.

---

## 1. Mesures en place (Phases 1–2)

| Mesure                      | Mise en œuvre                                                                                                                                                                                                                     |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| En-têtes HTTP de sécurité   | `next.config.ts` : `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, `X-DNS-Prefetch-Control: off` |
| HSTS                        | `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` en production uniquement                                                                                                                                |
| Signature du serveur        | `poweredByHeader: false` (supprime `X-Powered-By`)                                                                                                                                                                                |
| Secrets                     | `.env*` ignoré par Git sauf `.env.example` ; aucun secret dans le dépôt ; `src/lib/env.server.ts` protégé par `server-only`                                                                                                       |
| Validation de configuration | Validation Zod des variables publiques et serveur, erreurs explicites sans exposer les valeurs                                                                                                                                    |
| Séparation public / secret  | Seules les variables `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` sont accessibles au navigateur                                               |
| Rendu                       | Pas de `dangerouslySetInnerHTML`, échappement React par défaut                                                                                                                                                                    |
| Entrées de routes           | `src/proxy.ts` ne fait que de la redirection i18n ; aucune confiance accordée au proxy pour l'autorisation                                                                                                                        |
| Surface d'API               | Un seul endpoint public : `GET /api/v1/health`, sans donnée sensible                                                                                                                                                              |
| Dépendances                 | Versions épinglées, `npm audit` : 0 vulnérabilité connue à l'installation                                                                                                                                                         |
| Ressources front-end        | Phase 2 : aucun script tiers, aucune image distante, aucune police externe hors `next/font` auto-hébergé ; icônes SVG rendues côté serveur ; aucun formulaire ni collecte de donnée                                               |

---

## 2. Contrôles planifiés par phase

### Phase 3 — Base de données et authentification

- **RLS activée sur toutes les tables**, politiques par rôle (`anon`, `authenticated`, `admin`) documentées dans [DATABASE.md](DATABASE.md).
- Rôles stockés dans `user_roles`, jamais dans les métadonnées utilisateur.
- Fonctions `security definer` avec `set search_path = ''`.
- Sessions Supabase gérées par cookies via `@supabase/ssr` ; vérification serveur dans chaque layout protégé, Server Action et Route Handler.
- Protection des routes `/dashboard` et `/admin` côté serveur (redirection + vérification de rôle), pas seulement via le proxy.
- Politique de mot de passe forte, confirmation d'email, réinitialisation à usage unique.
- Aucune clé `SUPABASE_SECRET_KEY` dans un composant client ; client admin isolé dans un module `server-only`.

### Phase 4 — Contenu

- Contenu éditorial rendu en texte (pas de HTML brut externe) ; si du Markdown est introduit, assainissement strict.
- URLs externes (images, références) validées et rendues avec `rel="noopener noreferrer nofollow"`.
- Images distantes autorisées uniquement via `next/image` (`remotePatterns` limités) ou Supabase Storage.

### Phase 5 — IA

- Appels OpenAI **exclusivement côté serveur** ; clé jamais exposée.
- **Injection de prompt** : tout contenu externe (email, RSS, page web) est inséré dans un bloc de données délimité et étiqueté comme non fiable ; le prompt système interdit explicitement de suivre les instructions qu'il contient.
- Sorties structurées JSON Schema + validation Zod ; échec = retry borné puis statut `failed`, jamais de publication.
- Aucune donnée personnelle utilisateur envoyée à l'IA sans nécessité.
- Plafond mensuel (`OPENAI_MONTHLY_BUDGET_USD`), `max_output_tokens`, cache par empreinte, blocage si doublon.
- Journalisation des tokens et coûts estimés dans `ai_analyses`.

### Phase 6 — Automatisation n8n

- Webhooks entrants authentifiés par **HMAC SHA-256** (`AUTOMATION_WEBHOOK_SECRET`) + horodatage anti-rejeu + comparaison à temps constant.
- **Protection SSRF** à la vérification d'URL : schémas `http`/`https` uniquement, résolution DNS puis blocage des plages privées/loopback/link-local/métadonnées cloud, redirections limitées et revalidées, timeout et taille de réponse maximaux.
- Contenu externe traité comme non fiable ; jamais interprété comme instruction.
- Idempotence via `ingest_items.url_hash` unique ; journalisation dans `automation_logs`.
- Gmail : compte dédié, mot de passe d'application ou OAuth stocké dans les identifiants n8n, jamais dans le dépôt.
- Droit d'auteur : extrait court + lien source uniquement.

### Phase 7 — Administration

- Vérification `admin` dans chaque page, Server Action et Route Handler.
- Journalisation de chaque action sensible dans `admin_logs` (acteur, action, entité, avant/après sans secret).
- Aucune publication automatique : seul un administrateur peut passer un article en `published`.
- Formulaires protégés contre la CSRF (protections natives des Server Actions + vérification d'origine ; jetons pour les Route Handlers si nécessaire).

### Phase 8 — Comptes utilisateurs

- Cloisonnement par RLS (`auth.uid() = user_id`) sur bookmarks, historique, préférences, alertes, notifications.
- Validation Zod de toutes les entrées ; limitation de débit sur inscription, connexion, réinitialisation, newsletter.

### Phase 9 — Paiements

- Stripe Checkout / Customer Portal : aucune donnée de carte ne transite par nos serveurs.
- Webhook Stripe à signature vérifiée ; seule source de vérité pour `subscriptions`.
- Restrictions Premium vérifiées **côté serveur** (RLS + gardes de fonctionnalité), pas seulement masquées dans l'interface.

### Phase 10 — PWA

- Service worker limité aux ressources de l'application ; jamais de mise en cache de réponses personnalisées ou authentifiées.
- HTTPS obligatoire en production.

### Phase 11 — Sécurité et tests

- **CSP à nonce par requête** générée dans `src/proxy.ts` (remplace l'absence actuelle de CSP), `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`.
- Limitation de débit (rate limiting) sur les routes d'API et d'authentification.
- Tests automatisés : RLS (accès `anon`/`authenticated`), validation des entrées, négociation de langue, HMAC, garde anti-SSRF, en-têtes de sécurité, parcours d'authentification.
- Revue des dépendances (`npm audit`), vérification des secrets dans l'historique Git.
- Analyse des en-têtes avec un scanner externe avant mise en production.

### Phase 12 — Déploiement

- Variables d'environnement saisies dans Vercel/Supabase, jamais commitées.
- Accès Supabase restreints, rotation des clés documentée, sauvegardes vérifiées par une restauration test.
- Supervision de `/api/v1/health` et des erreurs.

---

## 3. Règles de manipulation des secrets

1. Ne jamais écrire un secret dans le code, un commentaire, un fichier de documentation ou une capture d'écran.
2. `.env.local` reste local ; `.env.example` ne contient que des noms de variables et des valeurs d'exemple non sensibles.
3. Toute variable préfixée `NEXT_PUBLIC_` est publique par définition.
4. La clé `SUPABASE_SECRET_KEY` contourne la RLS : usage strictement serveur, jamais dans une réponse HTTP.
5. En cas de fuite suspectée : rotation immédiate de la clé concernée, vérification des journaux, mise à jour des environnements Vercel/Supabase.

---

## 4. Signaler une vulnérabilité

À compléter lors de la Phase 12 avec une adresse de contact dédiée (ex. `security@<domaine>`), un délai de réponse cible et une politique de divulgation responsable. D'ici là, signaler tout problème directement au mainteneur du projet.

---

## 5. Journal des vérifications

| Date       | Vérification                                 | Résultat                         |
| ---------- | -------------------------------------------- | -------------------------------- |
| 2026-12-16 | `npm audit` à l'installation                 | 0 vulnérabilité                  |
| 2026-12-16 | En-têtes de sécurité sur `/fr` en production | Présents ; `X-Powered-By` absent |
| 2026-12-16 | Absence de secrets dans le dépôt             | Aucun secret ; `.env*` ignoré    |
