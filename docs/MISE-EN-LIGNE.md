# Mise en ligne — étape par étape

> **En pause** : Supabase est en cours de remplacement par PostgreSQL. Ne pas suivre les parties 2 à 5 ; elles seront réécrites à la fin du remplacement.

À suivre dans l'ordre. Les détails de chaque service sont dans [`DEPLOYMENT.md`](../DEPLOYMENT.md). Les clés se saisissent directement chez Supabase et Vercel : ne les envoyez à personne, ne les mettez pas dans Git.

**État au 24 décembre 2026** : le projet Supabase n'a que les quatre premières migrations et aucun article public. Rien n'est en ligne.

## 1. Le code

- [ ] La branche `feat/phase11-security` est fusionnée dans `main`, contrôles GitHub verts. Vercel publie `main`.

## 2. La base de données (Supabase)

Le projet actuel peut devenir celui de production, car il ne contient aucun contenu public. Il faudra alors un autre projet pour les essais : `npm run verify:db` ne doit plus jamais viser celui-ci.

- [ ] Dans **Authentication > Users**, supprimer les comptes d'essai.
- [ ] Copier les neuf migrations manquantes, depuis le dossier du projet, dans PowerShell :

```powershell
$m = Get-ChildItem supabase\migrations\20261224*.sql | Sort-Object Name | ForEach-Object { Get-Content $_.FullName -Raw -Encoding UTF8 }; (@("begin;") + $m + @("commit;")) -join "`n" | Set-Clipboard
```

- [ ] Dans **SQL Editor**, nouvelle requête, coller, **Run**. En cas d'erreur, rien n'est appliqué : garder le message, ne pas relancer morceau par morceau.
- [ ] Vérifier dans une nouvelle requête ; la réponse attendue est `t` ou `true` :

```sql
select to_regclass('public.rate_limits') is not null
  and not has_column_privilege('anon', 'public.articles', 'deep_analysis', 'select');
```

> Pour cette première mise en ligne, les neuf s'appliquent ensemble : aucun site public n'utilise l'ancien schéma. Ne pas utiliser `supabase db push` : les quatre premières ont été passées à la main, l'outil voudrait les refaire.

- [ ] **Authentication > Rate Limits** : activer **IP Address Forwarding**.
- [ ] **Authentication > Providers > Email** : confirmation activée, mot de passe de 12 caractères au moins.

## 3. Les e-mails de connexion

Sans cette étape, presque personne ne pourra s'inscrire : l'envoi intégré de Supabase est limité à quelques e-mails par heure.

- [ ] Vérifier un nom de domaine chez un service d'envoi (Resend, par exemple).
- [ ] **Authentication > Emails > SMTP Settings** : saisir ses identifiants.

## 4. L'hébergement (Vercel)

L'offre gratuite Hobby est réservée à un usage non commercial : un site qui vend des abonnements demande l'offre Pro. À valider avant de payer.

- [ ] Importer le dépôt GitHub, **sans déployer tout de suite**.
- [ ] Choisir pour les fonctions la région la plus proche de celle du projet Supabase.
- [ ] Saisir ces variables, pour l'environnement **Production** seulement :

| Variable                               | Valeur                                                          |
| -------------------------------------- | --------------------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL`                  | Adresse du site, en `https://`, sans `/` ni chemin à la fin     |
| `NEXT_PUBLIC_SUPABASE_URL`             | Supabase, **Project Settings > API**                            |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Clé `sb_publishable_…`                                          |
| `SUPABASE_SECRET_KEY`                  | Clé `sb_secret_…`, une nouvelle plutôt que celle de votre poste |

- [ ] Ne pas copier `.env.local` en entier : `DATABASE_ADMIN_URL` et les réglages Ollama n'ont rien à faire en ligne.
- [ ] Déployer. Si une variable manque ou est mal formée, la construction s'arrête et la nomme.
- [ ] Ajouter le nom de domaine, puis corriger `NEXT_PUBLIC_APP_URL` et redéployer. Le site impose HTTPS à ce domaine et à tous ses sous-domaines pendant deux ans.

## 5. Relier les deux

- [ ] Supabase, **Authentication > URL Configuration** : **Site URL** `https://<domaine>`, **Redirect URLs** `https://<domaine>/**`.

## 6. Essayer

- [ ] `https://<domaine>/api/v1/health` répond `"status":"ok"`.
- [ ] `https://<domaine>/robots.txt` et `/sitemap.xml` montrent le bon domaine.
- [ ] S'inscrire, recevoir l'e-mail, ouvrir le lien, se déconnecter, se reconnecter, demander un nouveau mot de passe.
- [ ] Nommer ce compte administrateur (`DEPLOYMENT.md` § 4.7), puis ouvrir l'administration.
- [ ] Se connecter depuis un téléphone en 4G : **Authentication > Audit Logs** montre l'adresse du téléphone.
- [ ] Parcourir le site avec Chrome, Firefox et Safari, console ouverte : aucune erreur « Content Security Policy ».
- [ ] Installer le site sur un iPhone et un Android.
- [ ] Faire surveiller `/api/v1/health` par un service d'alerte.
- [ ] Sauvegarder la base et essayer une restauration dans un autre projet.

## 7. Avant d'ouvrir au public

Les mentions légales, la politique de confidentialité et les conditions sont écrites, mais restent absentes du site tant qu'une information obligatoire manque. Pour lire le brouillon : `npm run dev`, puis `/fr/mentions-legales`, `/fr/confidentialite` et `/fr/conditions`.

- [ ] Faire relire les trois textes par un professionnel du droit. Points à lui poser : droit de rétractation et remboursement, TVA, médiateur, âge minimum, durée de conservation des factures, règles propres à votre pays. Les textes sont dans `src/lib/legal/documents.ts`.
- [ ] Saisir ces variables dans Vercel, **Production**, puis redéployer. **Elles sont affichées sur le site.**

| Variable             | Obligatoire | Contenu                                                      |
| -------------------- | ----------- | ------------------------------------------------------------ |
| `LEGAL_NAME`         | Oui         | Votre nom, ou celui de la société avec sa forme              |
| `LEGAL_ADDRESS`      | Oui         | Adresse postale                                              |
| `LEGAL_EMAIL`        | Oui         | Adresse de contact, lue régulièrement                        |
| `LEGAL_COUNTRY`      | Oui         | Pays dont le droit s'applique                                |
| `LEGAL_HOST`         | Oui         | Nom, adresse et contact de l'hébergeur, repris de son site   |
| `LEGAL_DIRECTOR`     | Non         | Responsable de la publication, si ce n'est pas `LEGAL_NAME`  |
| `LEGAL_REGISTRATION` | Non         | Numéro d'immatriculation, TVA, capital                       |
| `LEGAL_PHONE`        | Non         | Téléphone                                                    |
| `LEGAL_AUTHORITY`    | Non         | Autorité de protection des données de votre pays             |
| `LEGAL_MEDIATOR`     | Non         | Médiateur de la consommation, obligatoire dans certains pays |

- [ ] Vérifier les liens en bas de page, à l'inscription et sur la page des tarifs.

De vrais paiements Stripe sans ces informations arrêtent la mise en ligne.

## 8. Les fonctions en plus, une à la fois

Chacune est désactivée proprement tant que ses clés manquent. Après chaque ajout : redéployer, puis essayer.

| Fonction                     | Guide                      | Coût                      |
| ---------------------------- | -------------------------- | ------------------------- |
| Analyses et traductions IA   | `DEPLOYMENT.md` § 3        | À l'usage, plafonné       |
| Collecte automatique (n8n)   | `automation/n8n/README.md` | Un petit serveur          |
| E-mails d'alerte             | `DEPLOYMENT.md` § 4.11     | Offre gratuite limitée    |
| Newsletter                   | `DEPLOYMENT.md` § 4.12     | Comprise dans les e-mails |
| Notifications sur l'appareil | `DEPLOYMENT.md` § 4.13     | Gratuit                   |
| Abonnements Pro (Stripe)     | `DEPLOYMENT.md` § 4.10     | Commission par paiement   |

## En cas de problème

- **Le site** : Vercel, **Deployments**, choisir la version précédente, **Instant Rollback**.
- **La base** : elle ne revient pas en arrière avec le site. Restaurer la sauvegarde seulement si des données sont abîmées.
- **Une clé a fuité** : la révoquer chez le fournisseur, la remplacer dans Vercel, redéployer aussitôt.
