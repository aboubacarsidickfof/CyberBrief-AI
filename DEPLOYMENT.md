# Déploiement — CyberBrief AI

> **Statut : aucun déploiement n'a encore été réalisé.** Ce document décrit la procédure cible. Le déploiement effectif (GitHub → Vercel + Supabase + n8n) est prévu en Phase 12, après validation des phases fonctionnelles.

---

## 1. Environnements

| Environnement | Usage         | Hébergement                                     | Données                        |
| ------------- | ------------- | ----------------------------------------------- | ------------------------------ |
| Local         | Développement | `npm run dev` + Supabase local ou projet de dev | De test uniquement             |
| Preview       | Revue de PR   | Vercel Preview                                  | Projet Supabase de dev/staging |
| Production    | Public        | Vercel Pro (usage commercial)                   | Projet Supabase de production  |

---

## 2. Comptes et services externes

| Service        | Nécessaire à | Plan recommandé                                          | Coût indicatif                     |
| -------------- | ------------ | -------------------------------------------------------- | ---------------------------------- |
| GitHub         | Toutes       | Free                                                     | 0 $                                |
| Supabase       | Phase 3      | Free (dev), Pro (production)                             | 0 $ puis ~25 $/mois                |
| OpenAI         | Phase 5      | Pay-as-you-go avec plafond mensuel                       | Variable, plafonné (ex. 25 $/mois) |
| Vercel         | Phase 12     | Hobby (dev), Pro (production commerciale)                | 0 $ puis ~20 $/mois                |
| n8n            | Phase 6      | Auto-hébergé Docker (local, puis VPS)                    | 0 $ puis ~5–6 $/mois               |
| Gmail          | Phase 6      | Compte Google dédié + mot de passe d'application / OAuth | 0 $                                |
| Stripe         | Phase 9      | Standard                                                 | Commission par transaction         |
| Nom de domaine | Phase 12     | —                                                        | ~12 $/an                           |

Budget de croisière réaliste au lancement : ~50–60 $/mois + consommation IA plafonnée. Aucune dépense payante ne doit être engagée sans validation préalable.

---

## 3. Variables d'environnement

Voir [`.env.example`](.env.example). Récapitulatif :

| Variable                               | Portée      | Phase d'activation                   | Description                                           |
| -------------------------------------- | ----------- | ------------------------------------ | ----------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL`                  | Publique    | 1 (défaut : `http://localhost:3000`) | URL canonique sans slash final                        |
| `NEXT_PUBLIC_SUPABASE_URL`             | Publique    | 3                                    | URL du projet Supabase                                |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publique    | 3                                    | Clé publishable (ex-ANON_KEY)                         |
| `SUPABASE_SECRET_KEY`                  | **Serveur** | 3                                    | Clé secrète (ex-SERVICE_ROLE_KEY), contourne la RLS   |
| `OPENAI_API_KEY`                       | **Serveur** | 5                                    | Clé API OpenAI                                        |
| `OPENAI_MONTHLY_BUDGET_USD`            | Serveur     | 5                                    | Plafond mensuel (défaut 25)                           |
| `AUTOMATION_WEBHOOK_SECRET`            | **Serveur** | 6                                    | Secret HMAC partagé avec n8n (`openssl rand -hex 32`) |
| `STRIPE_SECRET_KEY`                    | **Serveur** | 9                                    | Clé secrète Stripe                                    |
| `STRIPE_WEBHOOK_SECRET`                | **Serveur** | 9                                    | Secret de signature du webhook Stripe                 |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`   | Publique    | 9                                    | Clé publique Stripe                                   |

Règles : ne jamais committer `.env.local` ; ne jamais préfixer un secret par `NEXT_PUBLIC_` ; saisir les valeurs de production directement dans Vercel / Supabase.

---

## 4. Développement local

```bash
npm install
copy .env.example .env.local
npm run dev
```

- Application : http://localhost:3000 (redirige vers `/fr` ou `/en`).
- Santé : http://localhost:3000/api/v1/health.

### Supabase local (à partir de la Phase 3)

Prérequis : Docker Desktop démarré.

```bash
npx supabase init          # une seule fois (déjà fait si le dossier supabase/ existe)
npx supabase start         # démarre PostgreSQL, Auth, Storage, Studio
npx supabase db reset      # applique les migrations + seed
npx supabase status        # affiche les URL et clés locales à reporter dans .env.local
```

> Ne jamais désactiver la RLS pour faciliter le développement local.

---

## 5. Intégration continue et Vercel (Phase 12)

1. Créer le dépôt GitHub privé et pousser `main`.
2. Importer le dépôt dans Vercel (framework détecté : Next.js ; commande de build : `npm run build`).
3. Renseigner les variables d'environnement par environnement (Preview / Production) dans Vercel.
4. Protéger la branche `main` : PR obligatoire, `npm run check` vert.
5. Vérifier après déploiement :
   - `GET /` → redirection vers `/fr` ou `/en` ;
   - `GET /api/v1/health` → `200` avec `status: "ok"` ;
   - en-têtes de sécurité présents (dont HSTS) ;
   - aucune erreur dans les journaux Vercel.

### Vérifications avant mise en production

- [ ] Toutes les migrations appliquées sur le projet Supabase de production.
- [ ] RLS activée et testée sur toutes les tables.
- [ ] Variables d'environnement de production complètes, aucune clé de test.
- [ ] Domaine configuré, `NEXT_PUBLIC_APP_URL` mis à jour, HTTPS actif.
- [ ] CSP à nonce active (Phase 11).
- [ ] Sauvegardes vérifiées par un test de restauration.
- [ ] Supervision de `/api/v1/health` en place.

---

## 6. n8n (Phase 6)

- **Local** : conteneur Docker avec volume persistant, identifiants Gmail/OpenAI stockés dans le gestionnaire de credentials n8n.
- **Production** : VPS dédié (Docker + HTTPS + sauvegarde des volumes), ou n8n Cloud si le coût est validé.
- Le workflow exporté est versionné dans `automation/n8n/`.
- Les webhooks appellent `https://<domaine>/api/v1/automation/*` avec signature HMAC.

---

## 7. Sauvegardes et restauration

- Sauvegardes automatiques Supabase (quotidiennes en plan Pro).
- Export logique manuel : `npx supabase db dump -f backup.sql` (à planifier périodiquement et à stocker hors du dépôt).
- Test de restauration obligatoire avant la mise en production, puis périodiquement.
- Ne jamais stocker de sauvegarde contenant des données personnelles dans un dépôt Git.

---

## 8. Dépannage

| Symptôme                                              | Cause probable                                     | Solution                                                                                 |
| ----------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `npm run dev` : port 3000 occupé                      | Autre processus sur le port                        | `npm run dev -- -p 3001`                                                                 |
| `[env:client] Variables d'environnement invalides`    | `NEXT_PUBLIC_APP_URL` mal formée dans `.env.local` | Corriger l'URL (ex. `http://localhost:3000`), redémarrer                                 |
| `next/root-params` introuvable ou types manquants     | Types de routes non générés                        | `npm run typecheck` (exécute `next typegen`) puis redémarrer                             |
| Build échoue sur le téléchargement des polices Google | Réseau restreint                                   | Autoriser `fonts.googleapis.com` / `fonts.gstatic.com` ou passer à `next/font/local`     |
| Erreur « `dynamic` / `revalidate` not supported »     | Option incompatible avec `cacheComponents`         | Retirer l'export ; utiliser `use cache` + `cacheLife`/`cacheTag` ou `await connection()` |
| Boucle de redirection sur `/`                         | Proxy non chargé ou mauvais emplacement            | Vérifier que le fichier est bien `src/proxy.ts` et que le serveur a été redémarré        |
| 404 sur une langue                                    | Langue non supportée                               | Ajouter la langue dans `src/lib/i18n/config.ts` et `messages/<code>.json`                |
| Erreur `server-only` à l'import d'un module serveur   | Module importé depuis un Client Component          | Déplacer l'appel dans un Server Component, une Server Action ou une Route Handler        |
| `supabase start` échoue                               | Docker arrêté                                      | Démarrer Docker Desktop puis relancer                                                    |

---

## 9. Commandes utiles

```bash
npm run check                       # lint + typecheck + build
npm run start -- -p 3100            # tester le build localement
npx supabase db push                # appliquer les migrations au projet distant lié
npx vercel                          # déploiement preview (après liaison du projet)
npx vercel --prod                   # déploiement production
```
