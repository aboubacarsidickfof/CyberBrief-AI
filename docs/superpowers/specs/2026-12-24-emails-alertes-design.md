# E-mails d'alerte (Phase 9, tranche 2)

Approuvé le 24 décembre 2026.

## But

Prévenir par e-mail un lecteur qui l'a demandé, sans jamais lui envoyer deux fois le même message.

## Règles

- **Réglage par compte** : aucun e-mail (défaut), dès la publication, chaque jour ou chaque semaine.
  La migration désactive les e-mails pour tous : personne ne les a encore choisis. Seules les
  notifications reçues après l'activation sont envoyées.
- **Passages** : n8n appelle le site toutes les 15 minutes avec sa signature habituelle. Le résumé
  quotidien contient ce qui précède 8 h, l'hebdomadaire ce qui précède lundi 8 h (Europe/Paris) : un
  passage manqué est donc rattrapé au suivant.
- **Revérifié à l'envoi** : article publié, Premium réservé aux rôles concernés, notification non lue,
  adresse confirmée, moins de 14 jours.
- **Un e-mail groupé** par lecteur : 20 articles au plus, puis un lien vers les autres. Langue
  préférée du compte ; titre français si la traduction n'est pas publiée.
- **Désinscription** : lien sans connexion avec bouton de confirmation (les antivirus ouvrent les
  liens), et bouton des messageries (RFC 8058). Jeton aléatoire par compte, connu du serveur seul.

## Ne pas envoyer deux fois

`claim_alert_emails` réserve les notifications dans un lot enregistré avant l'appel à Resend ;
l'identifiant du lot sert de clé d'idempotence (valable 24 heures chez Resend).

| Réponse                               | Suite                                                   |
| ------------------------------------- | ------------------------------------------------------- |
| Acceptée                              | Lot envoyé                                              |
| Quota, limite, clé ou domaine refusés | Lot libéré, passage arrêté, repris au suivant           |
| Adresse refusée                       | Lot clos ; les notifications restent sur le site        |
| Incertaine (panne, délai)             | Même lot et même clé au passage suivant                 |
| Incertaine depuis 23 heures           | Lot abandonné : la clé ne protégerait plus d'un doublon |

## Écarté

- **Envoi à la publication** : une panne de Resend toucherait l'administrateur qui publie.
- **Bibliothèque `resend`** : un seul appel HTTP suffit.
- **Tâche programmée Vercel** : une seule par jour sur l'offre gratuite.

## Hors périmètre

Newsletter, fréquence par alerte, traitement automatique des adresses disparues, suivi des ouvertures.
