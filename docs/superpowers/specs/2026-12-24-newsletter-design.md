# Newsletter hebdomadaire (Phase 9, tranche 3)

Approuvé le 24 décembre 2026.

## But

Envoyer chaque jeudi les articles de la semaine, déjà validés par un humain, à toute personne qui l'a demandé et confirmé.

## Numéro

- Jeudi 8 h (Europe/Paris) : articles publiés depuis le numéro précédent (7 jours pour le premier, 14 au plus), 10 au maximum, les plus critiques d'abord. Aucun Premium.
- Sélection figée à la création du numéro ; un article dépublié ensuite n'est plus envoyé.
- Aucun article : aucun e-mail. Il faut avoir confirmé avant le jeudi 8 h pour recevoir le numéro.
- Un numéro part jusqu'au jeudi suivant, puis ce qui reste est abandonné.

## Inscription

- Formulaire en pied de page, sans compte. L'e-mail de confirmation part après la réponse : ni le texte ni le délai ne disent si l'adresse est déjà inscrite.
- Lien valable 48 heures ; l'ouvrir ne suffit pas, il faut cliquer sur le bouton. Seule l'empreinte du jeton est enregistrée.
- Limites : une confirmation toutes les 10 minutes par adresse, 5 demandes par visiteur et 30 confirmations au total par 24 heures.
- Demande non confirmée effacée après 7 jours, adresse désinscrite après 30 jours, abonnement effacé avec le compte de même adresse.

## Envoi

- Même appel n8n que les alertes, qui passent d'abord. Même mécanique contre les doublons : un envoi enregistré avant l'appel à Resend, son identifiant comme clé d'idempotence.
- `NEWSLETTER_DAILY_LIMIT` (70 par défaut) réserve le reste du quota gratuit de Resend (100 par jour) aux alertes et aux confirmations. L'ordre des abonnés change à chaque numéro.

## Écarté

- **Numéro rédigé à la main** : demande un éditeur et du travail chaque semaine.
- **Listes et « Broadcasts » de Resend** : les adresses seraient gérées à deux endroits.

## Hors périmètre

Suivi des ouvertures, thèmes au choix, publicité, retrait automatique des adresses disparues.
