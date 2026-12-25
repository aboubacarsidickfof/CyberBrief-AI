# Mise en ligne — étape par étape

À suivre dans l'ordre. Les détails de chaque service sont dans [`DEPLOYMENT.md`](../DEPLOYMENT.md). Les clés se saisissent directement chez Vercel : ne les envoyez à personne, ne les mettez pas dans Git.

**État au 24 décembre 2026** : le site fonctionne sur PostgreSQL, sans Supabase. Rien n'est en ligne.

## 1. Le code

- [ ] La branche `feat/postgresql` est fusionnée dans `main`, contrôles GitHub verts. Vercel publie `main`.

> **Sur votre propre serveur** : suivre [SERVEUR.md](SERVEUR.md) à la place des parties 2, 4 et 5. Le reste de cette liste vaut dans les deux cas.

## 2. La base de données

- [ ] Choisir un hébergeur PostgreSQL et valider son prix. Il faut : PostgreSQL 15 ou plus, une base vide réservée au site, un compte qui peut créer des rôles, des sauvegardes automatiques, et une région proche de vos lecteurs.
- [ ] Copier l'adresse administrateur **directe** (sans « pooler »), puis lancer dans PowerShell, depuis le dossier du projet :

```powershell
npm run db:setup -- --online
```

- [ ] Coller l'adresse : elle reste invisible. La réponse attendue est « 16 migrations appliquées. ». Les réglages du site sont alors dans `.env.en-ligne`.

En cas d'erreur, la migration concernée est annulée : garder le message, corriger, puis relancer la même commande. Détails : `DEPLOYMENT.md` § 4.2.

## 3. Les e-mails de compte

Sans cette étape, personne ne peut s'inscrire ni retrouver son mot de passe.

- [ ] Suivre les points 1 à 4 de `DEPLOYMENT.md` § 4.11 : nom de domaine vérifié chez Resend, clé limitée à l'envoi, expéditeur.

## 4. L'hébergement (Vercel)

L'offre gratuite Hobby est réservée à un usage non commercial : un site qui vend des abonnements demande l'offre Pro. À valider avant de payer.

- [ ] Importer le dépôt GitHub, **sans déployer tout de suite**.
- [ ] Choisir pour les fonctions la région la plus proche de celle de la base.
- [ ] Saisir ces variables, pour l'environnement **Production** seulement :

| Variable              | Valeur                                                      |
| --------------------- | ----------------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL` | Adresse du site, en `https://`, sans `/` ni chemin à la fin |
| `DATABASE_URL`        | Copiée de `.env.en-ligne`                                   |
| `AUTH_SECRET`         | Copiée de `.env.en-ligne`                                   |
| `RESEND_API_KEY`      | Clé d'envoi Resend                                          |
| `EMAIL_FROM`          | Expéditeur, sur le domaine vérifié                          |

- [ ] Supprimer `.env.en-ligne` une fois les valeurs copiées.
- [ ] Ne pas copier `.env.local` : c'est la base de votre poste.
- [ ] Déployer. Si une variable manque ou est mal formée, la construction s'arrête et la nomme.
- [ ] Ajouter le nom de domaine, puis corriger `NEXT_PUBLIC_APP_URL` et redéployer. Le site impose HTTPS à ce domaine et à tous ses sous-domaines pendant deux ans.

## 5. Les connexions à la base

- [ ] Vérifier chez l'hébergeur le nombre de connexions permises. Si le site en manque, remplacer dans Vercel l'hôte de `DATABASE_URL` par celui du « pooler » en mode transaction, avec le même compte et `sslmode=verify-full`. **Cette variante n'a pas été essayée.**

## 6. Essayer

- [ ] `https://<domaine>/api/v1/health` répond `"status":"ok"`.
- [ ] `https://<domaine>/robots.txt` et `/sitemap.xml` montrent le bon domaine.
- [ ] S'inscrire, recevoir l'e-mail, ouvrir le lien, se déconnecter, se reconnecter, demander un nouveau mot de passe.
- [ ] Nommer ce compte administrateur (`DEPLOYMENT.md` § 4.7), puis ouvrir l'administration.
- [ ] Se tromper 11 fois de mot de passe depuis un téléphone en 4G : « Trop de tentatives » s'affiche, et la connexion reste possible depuis un autre réseau.
- [ ] Parcourir le site avec Chrome, Firefox et Safari, console ouverte : aucune erreur « Content Security Policy ».
- [ ] Installer le site sur un iPhone et un Android.
- [ ] Faire surveiller `/api/v1/health` par un service d'alerte.
- [ ] Sauvegarder la base et essayer une restauration dans une autre base.

## 7. Avant d'ouvrir au public

Les mentions légales, la politique de confidentialité et les conditions sont écrites, mais restent absentes du site tant qu'une information obligatoire manque. Pour lire le brouillon : `npm run dev`, puis `/fr/mentions-legales`, `/fr/confidentialite` et `/fr/conditions`.

- [ ] Faire relire les trois textes par un professionnel du droit. Points à lui poser : droit de rétractation et remboursement, TVA, médiateur, âge minimum, durée de conservation des factures, règles propres à votre pays. Les textes sont dans `src/lib/legal/documents.ts`.
- [ ] Saisir ces variables dans Vercel, **Production**, puis redéployer. **Elles sont affichées sur le site.**

| Variable             | Obligatoire | Contenu                                                                                   |
| -------------------- | ----------- | ----------------------------------------------------------------------------------------- |
| `LEGAL_NAME`         | Oui         | Votre nom, ou celui de la société avec sa forme                                           |
| `LEGAL_ADDRESS`      | Oui         | Adresse postale                                                                           |
| `LEGAL_EMAIL`        | Oui         | Adresse de contact, lue régulièrement                                                     |
| `LEGAL_COUNTRY`      | Oui         | Pays dont le droit s'applique                                                             |
| `LEGAL_HOST`         | Oui         | Nom, adresse et contact de l'hébergeur du site, et de celui de la base s'il est différent |
| `LEGAL_DIRECTOR`     | Non         | Responsable de la publication, si ce n'est pas `LEGAL_NAME`                               |
| `LEGAL_REGISTRATION` | Non         | Numéro d'immatriculation, TVA, capital                                                    |
| `LEGAL_PHONE`        | Non         | Téléphone                                                                                 |
| `LEGAL_AUTHORITY`    | Non         | Autorité de protection des données de votre pays                                          |
| `LEGAL_MEDIATOR`     | Non         | Médiateur de la consommation, obligatoire dans certains pays                              |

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
