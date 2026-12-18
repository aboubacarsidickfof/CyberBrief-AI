# Sécurité — CyberBrief AI

La sécurité est une priorité absolue. Ce document distingue ce qui est **en place (Phases 1–4)** de ce qui est **planifié** pour les phases suivantes.

---

## 1. Mesures en place (Phases 1–4)

### Socle HTTP et configuration

| Mesure                      | Mise en œuvre                                                                                                                                                                                                                                                                                                                                              |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| En-têtes HTTP de sécurité   | `next.config.ts` : `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, `X-DNS-Prefetch-Control: off`                                                                                                                          |
| HSTS                        | `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` en production uniquement                                                                                                                                                                                                                                                         |
| Signature du serveur        | `poweredByHeader: false` (supprime `X-Powered-By`)                                                                                                                                                                                                                                                                                                         |
| Secrets                     | `.env*` ignoré par Git sauf `.env.example` ; aucun secret dans le dépôt ; `src/lib/env.server.ts` et `src/lib/supabase/admin.ts` protégés par `server-only`                                                                                                                                                                                                |
| Validation de configuration | Validation Zod des variables publiques et serveur, erreurs explicites sans exposer les valeurs                                                                                                                                                                                                                                                             |
| Séparation public / secret  | Seules les variables `NEXT_PUBLIC_*` sont intégrées au navigateur. `SUPABASE_SECRET_KEY` n'est jamais préfixée `NEXT_PUBLIC_` et n'est lue que côté serveur/scripts                                                                                                                                                                                        |
| Rendu                       | Pas de `dangerouslySetInnerHTML`, échappement React par défaut (vérifié avec un nom affiché contenant du HTML)                                                                                                                                                                                                                                             |
| Surface d'API               | `GET /api/v1/health` (sonde sans donnée sensible) et cinq endpoints publics de lecture du contenu publié (`/api/v1/articles`, `/articles/:slug`, `/categories`, `/vulnerabilities`, `/vulnerabilities/:cveId`) ; le callback d'authentification est une route de navigation à redirection. Toutes les réponses `/api/v1` portent `Cache-Control: no-store` |
| Dépendances                 | Versions épinglées, `npm audit` : 0 vulnérabilité connue                                                                                                                                                                                                                                                                                                   |
| Ressources front-end        | Aucun script tiers, aucune image distante, aucune police externe hors `next/font` auto-hébergé ; icônes SVG rendues côté serveur                                                                                                                                                                                                                           |

### Base de données (RLS et moindre privilège)

- **RLS activée sur les 23 tables** du schéma `public`, sans exception.
- **Privilèges révoqués puis accordés explicitement** : `anon`, `authenticated` et `service_role` uniquement. Aucun accès direct `anon` en dehors du contenu public publié (langues/catégories actives, sources actives en colonnes restreintes, articles publiés non premium, traductions et liens de catégories visibles, vulnérabilités) et de la fonction `record_article_view()`.
- **Cloisonnement utilisateur** : chaque utilisateur authentifié n'accède qu'à ses propres `profiles` (colonnes modifiables limitées à `display_name`, `avatar_url`, `locale`), `user_roles` (lecture seule), `user_preferences`, `user_favorite_categories`, `subscriptions` (lecture seule), `bookmarks`, `reading_history`, `alerts` et `notifications` (`read_at` seul champ modifiable). Les rôles `pro`, `business`, `free` et même `admin` ne voient jamais les données d'un autre utilisateur en dehors des tables explicitement administrables.
- **Rôle stocké dans `user_roles`**, jamais dans les métadonnées `auth.users`. Les politiques d'écriture éditoriale exigent `public.is_admin()` ; la lecture Premium utilise `public.has_role(array['pro','business','admin'])`. Ces fonctions sont `security definer` avec `set search_path = ''` et ne retournent qu'un booléen.
- **Validation humaine garantie par la base** : contraintes `CHECK` sur `articles` (`published` ⇒ `published_at`, `validated_by`, `validated_at` renseignés) et `article_translations` (`published` ⇒ `validated_by`, `validated_at` renseignés). Un article `draft`, `pending_review`, `rejected`, `archived` ou premium n'est jamais visible des rôles non autorisés.
- **Tables réservées au serveur** : `ingest_items`, `ai_analyses`, `admin_logs`, `automation_logs`, `article_views` et `newsletter_subscribers` ne sont pas modifiables par un client authentifié (même admin) ; seules les fonctions serveur / `service_role` écrivent. `record_article_view()` valide le format de l'empreinte anonyme et n'enregistre que des vues d'articles publiés.
- **Aucune extension PostgreSQL** : pas de surface d'attaque supplémentaire (`citext`, `pgcrypto` non installées).
- Détail exhaustif (matrice par table) : [DATABASE.md](DATABASE.md) § 6.

### Authentification

| Mesure                             | Mise en œuvre                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client Supabase serveur            | `createServerClient` (`@supabase/ssr`) lié aux cookies de la requête, `flowType` PKCE par défaut ; aucun `createBrowserClient` n'est utilisé pour l'authentification                                                                                                                                                                          |
| Cookies de session                 | `httpOnly: true` (jeton inaccessible au JavaScript), `sameSite: "lax"`, `secure: true` lorsque `NEXT_PUBLIC_APP_URL` est en HTTPS, `path: "/"` ; configuration partagée entre le proxy et le client serveur (`getSupabaseCookieOptions()`)                                                                                                    |
| Rafraîchissement de session        | Assuré dans `src/proxy.ts` (cookies et en-têtes anti-cache propagés, y compris sur les redirections)                                                                                                                                                                                                                                          |
| Vérification d'identité            | `supabase.auth.getClaims()` côté serveur dans le DAL `src/lib/auth/dal.ts` (`server-only`, mémoïsé par requête) ; jamais de confiance à un cookie, un en-tête ou une donnée client                                                                                                                                                            |
| Défense en profondeur              | Le proxy ne fait qu'une garde optimiste sur `/tableau-de-bord` et `/dashboard`. Chaque page protégée appelle `requireUser()`, qui revérifie la session. `requireAdmin()` est prêt pour la Phase 7. Rôle inconnu ou illisible ⇒ repli sur `free`                                                                                               |
| Validation des entrées             | Schémas Zod côté serveur pour chaque Server Action (`signUpSchema`, `loginSchema`, `forgotPasswordSchema`, `resetPasswordSchema`), avec revalidation complète de `locale`, `next` et des champs masqués                                                                                                                                       |
| Politique de mot de passe          | 12 caractères minimum, 72 octets UTF-8 maximum, au moins une majuscule, une minuscule et un chiffre, confirmation identique ; réutilisation de l'ancien mot de passe refusée par Supabase (`same_password` → message dédié)                                                                                                                   |
| Anti-énumération                   | Connexion : message générique unique pour identifiants invalides. Inscription d'une adresse déjà existante : réponse identique à un succès (`signup_check_email`). Mot de passe oublié : réponse générique identique dans tous les cas (hors limitation de débit)                                                                             |
| Anti open redirect                 | `sanitizeNextPath()` n'accepte qu'un chemin interne à la locale courante (`/fr/...`, `/fr`, `/en/...`), de 512 caractères maximum, sans schéma, sans `//`, sans antislash ni caractère de contrôle. Utilisé côté page (champ `suivant`), côté Server Actions (destination de redirection) et dans le callback (`next`)                        |
| Callback `/{locale}/auth/callback` | Gère `error`, l'échange PKCE (`code`) et la vérification OTP (`token_hash` + `type` restreint à `signup`, `invite`, `magiclink`, `recovery`, `email_change`, `email`). Toute erreur, combinaison incomplète ou exception → redirection générique vers `/{locale}/connexion?etat=lien-invalide`. Réponse toujours en `Cache-Control: no-store` |
| Réinitialisation du mot de passe   | Exige une session de récupération valide (`getClaims()`), sinon panneau « Lien invalide » sans formulaire. Après succès : `signOut({ scope: "global" })` pour révoquer toutes les sessions, puis redirection vers `/{locale}/connexion?etat=mot-de-passe-modifie`                                                                             |
| Déconnexion                        | Server Action dédiée (`signOut()`), puis redirection vers la connexion avec notice ; la révocation reste effective même si l'appel réseau échoue                                                                                                                                                                                              |
| Trigger d'inscription              | `handle_new_user()` crée profil, rôle `free`, préférences et abonnement `free`/`active` côté base, indépendamment du client                                                                                                                                                                                                                   |
| Indexation                         | Pages de connexion, inscription, mot de passe et espace personnel en `robots: noindex, nofollow`                                                                                                                                                                                                                                              |

### Centre de contenu et API publique (Phase 4)

| Mesure                      | Mise en œuvre                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rendu sans HTML externe     | Titres, résumés, analyses, listes, glossaires et références sont rendus comme texte par React (échappement automatique), jamais via `dangerouslySetInnerHTML`. Les champs `jsonb` sont lus défensivement (`src/lib/content/structure.ts`) : listes plafonnées, textes tronqués, caractères de contrôle retirés                                                               |
| Liens externes              | Seules les URL absolues `https://` sans identifiants intégrés sont conservées (`safeHttpsUrl`, 2048 caractères max) ; les autres sont ignorées. Les liens sources, références, correctifs et sources officielles sont rendus avec `rel="noopener noreferrer nofollow"`                                                                                                       |
| Contenu publié uniquement   | Les requêtes d'articles filtrent explicitement `status = 'published'` en plus de la RLS ; la RLS masque les articles et traductions non publiés ainsi que le contenu Premium aux rôles non autorisés. Les catégories sont limitées à `is_active = true` et aux traductions existantes. Les vulnérabilités sont lues via la RLS publique (écriture admin)                     |
| Analyse approfondie Premium | `deepAnalysis` n'est renvoyée qu'aux rôles `pro`, `business` et `admin` (page et API), via `getCurrentUser()` côté serveur ; sinon le champ vaut `null` / est remplacé par un encart de verrouillage. Les champs internes (`validated_by`, `search_vector`, etc.) ne sont jamais sérialisés                                                                                  |
| Validation des entrées      | Filtres de pages et paramètres d'API validés par Zod (`src/lib/validation/content.ts`) : locale, slugs de catégorie, identifiants CVE, dates ISO (bornées, `from ≤ to`), pagination (1–10000, 1–50), longueurs de recherche/produit, énumérations. Côté API, toute valeur invalide renvoie `400 validation_error` sans requête base ; côté pages, repli sur des filtres sûrs |
| Redirections canoniques     | Le proxy redirige les slugs de section de mauvaise langue en 307 vers le slug canonique de la locale courante en conservant la chaîne de requête (`canonicalContentPath()`). Aucune redirection externe pilotée par l'utilisateur                                                                                                                                            |
| Erreurs et journalisation   | Les erreurs Supabase sont journalisées côté serveur (code uniquement, sans données sensibles) et renvoyées génériquement (`503 service_unavailable` en API, panneau d'indisponibilité en page). Aucune trace d'exception ni détail de base n'atteint le client                                                                                                               |
| Indexation                  | Pages de recherche et réponses 404 en `noindex` ; `canonical` et `hreflang` contrôlés par `src/lib/seo.ts`. Les `notFound()` streamés renvoient HTTP 200 avec `<meta name="robots" content="noindex">` (comportement Cache Components documenté)                                                                                                                             |
| Absence de cache partagé    | Toutes les réponses `/api/v1` en `Cache-Control: no-store`, car elles peuvent dépendre de la session (visibilité Premium) ; aucune lecture de contenu n'est mise en cache serveur à ce stade                                                                                                                                                                                 |

### Limites connues à ce stade

- **Envoi d'e-mails** : l'inscription publique et la réinitialisation dépendent du service d'e-mail Supabase. Sans SMTP personnalisé configuré dans le Dashboard, le quota intégré peut renvoyer `429 over_email_send_rate_limit`, et les URL de redirection doivent être autorisées dans **Authentication > URL Configuration** (sinon les liens retombent sur la Site URL). Voir [DEPLOYMENT.md](DEPLOYMENT.md) § 4.
- **Rate limiting applicatif** : aucune limitation de débit par IP n'est encore implémentée dans l'application (les Server Actions s'appuient sur les protections intégrées de Supabase Auth et sur des messages génériques). Le rate limiting applicatif sur l'authentification et les routes d'API est planifié en Phase 11.
- **CSP, CSRF renforcée, tests automatisés en CI** : Phase 11. Les Server Actions bénéficient des protections natives de Next.js (vérification d'origine, méthodes POST uniquement).
- **Rotation des clés** : la clé secrète `SUPABASE_SECRET_KEY` est stockée uniquement dans `.env.local` (ignoré par Git) et devra être saisie dans les variables d'environnement Vercel en Phase 12.

---

## 2. Contrôles planifiés par phase

### Phase 4 — Contenu (livrée)

- Contenu éditorial rendu en texte (pas de HTML brut externe) ; champs `jsonb` lus défensivement (`src/lib/content/structure.ts`).
- URLs externes limitées à `https://` valides et rendues avec `rel="noopener noreferrer nofollow"`.
- Pages publiques et API filtrées par la RLS et la locale ; analyse approfondie conditionnée au rôle serveur.
- Aucune image distante chargée : les couvertures d'articles distantes ne sont pas rendues à ce stade (si `next/image` est introduit, `remotePatterns` devra être limité ou passer par Supabase Storage).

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
- Idempotence via `ingest_items.url_hash` unique ; journalisation dans `automation_logs` (écriture `service_role` uniquement).
- Gmail : compte dédié, mot de passe d'application ou OAuth stocké dans les identifiants n8n, jamais dans le dépôt.
- Droit d'auteur : extrait court + lien source uniquement.

### Phase 7 — Administration

- Vérification `admin` dans chaque page, Server Action et Route Handler (`requireAdmin()` + RLS).
- Journalisation de chaque action sensible dans `admin_logs` via `service_role` (acteur, action, entité, avant/après sans secret) ; lecture réservée aux admins.
- Aucune publication automatique : seul un administrateur peut passer un article en `published` (garanti aussi par la contrainte `articles_published_requires_validation`).
- Formulaires protégés contre la CSRF (protections natives des Server Actions + vérification d'origine).

### Phase 8 — Comptes utilisateurs

- Exploitation des politiques RLS déjà en place (`auth.uid() = user_id`) sur favoris, historique, préférences, alertes, notifications.
- Validation Zod de toutes les entrées ; limitation de débit sur inscription, connexion, réinitialisation, newsletter.

### Phase 9 — Paiements

- Stripe Checkout / Customer Portal : aucune donnée de carte ne transite par nos serveurs.
- Webhook Stripe à signature vérifiée ; seule source de vérité pour `subscriptions` (écriture `service_role`, clients en lecture seule).
- Restrictions Premium vérifiées **côté serveur** (RLS + gardes de fonctionnalité), pas seulement masquées dans l'interface.

### Phase 10 — PWA

- Service worker limité aux ressources de l'application ; jamais de mise en cache de réponses personnalisées ou authentifiées.
- HTTPS obligatoire en production (`Secure` sur les cookies de session).

### Phase 11 — Sécurité et tests

- **CSP à nonce par requête** générée dans `src/proxy.ts` (absente aujourd'hui), `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`.
- Limitation de débit applicative sur les Server Actions d'authentification et les routes d'API.
- Automatisation en CI des vérifications : matrice RLS (`verify:db` sur une base de test), parcours d'authentification, en-têtes, validation des entrées, HMAC, garde anti-SSRF.
- Revue des dépendances (`npm audit`), vérification des secrets dans l'historique Git.
- Analyse des en-têtes avec un scanner externe avant mise en production.

### Phase 12 — Déploiement

- Variables d'environnement saisies dans Vercel/Supabase, jamais commitées.
- Supabase Auth : Site URL et Redirect URLs de production, SMTP personnalisé, politique de mot de passe (longueur minimale 12) alignée sur l'application.
- Accès Supabase restreints, rotation des clés documentée, sauvegardes vérifiées par une restauration test.
- Supervision de `/api/v1/health` et des erreurs.

---

## 3. Règles de manipulation des secrets

1. Ne jamais écrire un secret dans le code, un commentaire, un fichier de documentation ou une capture d'écran.
2. `.env.local` reste local ; `.env.example` ne contient que des noms de variables et des valeurs d'exemple non sensibles.
3. Toute variable préfixée `NEXT_PUBLIC_` est publique par définition.
4. La clé `SUPABASE_SECRET_KEY` contourne la RLS : usage strictement serveur (scripts, client `server-only`), jamais dans une réponse HTTP ni dans un composant client.
5. En cas de fuite suspectée : rotation immédiate de la clé concernée dans le Dashboard Supabase, mise à jour des environnements, vérification des journaux.

---

## 4. Signaler une vulnérabilité

À compléter lors de la Phase 12 avec une adresse de contact dédiée (ex. `security@<domaine>`), un délai de réponse cible et une politique de divulgation responsable. D'ici là, signaler tout problème directement au mainteneur du projet.

---

## 5. Journal des vérifications

| Date       | Vérification                                                                        | Résultat                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-16 | `npm audit` (installation et Phase 3)                                               | 0 vulnérabilité                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 2026-12-16 | En-têtes de sécurité sur `/fr` et `/fr/connexion` en production                     | Présents ; `X-Powered-By` absent ; `Referrer-Policy`, `Permissions-Policy`, `COOP` conformes                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2026-12-16 | Absence de secrets dans le dépôt                                                    | `.env.local` ignoré ; aucun secret suivi par Git                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 2026-12-16 | `npm run verify:db` sur le projet Supabase hébergé                                  | **250/250 contrôles réussis** : 23 tables (anon, free A/B, pro, business, admin, ghost), trigger d'inscription, fonctions `is_admin()`/`has_role()`, visibilité Premium, contraintes de validation, `record_article_view()`, refus des écritures directes réservées au serveur, CRUD admin, nettoyage vérifié                                                                                                                                                                                                                                   |
| 2026-12-16 | E2E authentification (Chrome headless, build de production local, Supabase hébergé) | **111/111 contrôles réussis** : en-têtes, redirections canoniques, garde d'accès 307, validations FR/EN, notices, anti open redirect (`https://`, `//`, `/\`, autre langue, `javascript:`), cookies de session `HttpOnly`/`SameSite`, absence de vérificateur PKCE résiduel, callback `token_hash` (signup et recovery), confirmation d'e-mail, réinitialisation (réutilisation refusée, sessions révoquées, ancien mot de passe refusé, nouveau accepté), échappement d'un nom affiché HTML, responsive 360/390/1440 px, aucune erreur console |
| 2026-12-16 | `npm run lint`, `npm run typecheck`, `npm run build`                                | Réussis (contrôle `npm run check`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 2026-12-16 | Sonde `GET /api/v1/health` sur le build `0.3.0`                                     | `200`, `version: "0.3.0"`, `Cache-Control: no-store`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 2026-12-17 | Pages et API du centre de contenu (build `0.4.0`, serveur local, Supabase hébergé)  | **58/58 contrôles réussis** avec données de test temporaires supprimées ensuite : articles FR/EN, repli sur original, analyse approfondie masquée sans rôle autorisé, catégories, recherche, filtres, fiche CVE, sérialisation sans champs internes, `Cache-Control: no-store`, erreurs `400`/`404` ; redirections de slugs avec query string conservée ; pages vides honnêtes sans données publiées                                                                                                                                            |
| 2026-12-17 | Validation de l'API publique sur build `0.4.0`                                      | `400 validation_error` (`page=0`, `limit=51`, `locale=de`, `exploited_in_wild=maybe`, `from > to`), `404 not_found` (slug/CVE invalides ou absents), enveloppes JSON et `Cache-Control: no-store` conformes ; `q` vide normalisé sans erreur                                                                                                                                                                                                                                                                                                    |
