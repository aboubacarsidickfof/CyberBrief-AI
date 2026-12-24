# Abonnements Pro (Phase 9, tranche 1)

Approuvé le 24 décembre 2026.

## But

Vendre une seule offre payante, Pro, sans qu'aucune donnée bancaire passe par le site et sans
qu'un accès puisse s'ouvrir autrement que par un paiement confirmé.

## Approche retenue

Stripe Checkout et l'espace client de Stripe, pages hébergées par Stripe. Écartés : un formulaire de
carte intégré (plus de code et d'obligations de sécurité) et de simples liens de paiement (rien ne
relie le paiement au compte).

## Règles

- **Offre** : tous les prix récurrents actifs du produit `STRIPE_PRO_PRODUCT_ID`, au mois et à l'an.
  Le site les affiche ; il ne les fixe pas. Sans configuration, l'abonnement est annoncé non ouvert.
- **Accès** : ouvert pour `active`, `trialing` et `past_due` (Stripe réessaie), retiré sinon.
- **Source de vérité** : à chaque message signé, le serveur relit tous les abonnements du client chez
  Stripe et retient le meilleur. Le contenu et l'ordre des messages n'ont donc pas d'importance. Une
  lecture plus ancienne que la dernière enregistrée est ignorée.
- **Rôle** : Stripe ne fait passer que de `free` à `pro`, et ne retire que le `pro` qu'il a donné
  (`user_roles.from_subscription`). Tout changement fait par un administrateur efface cette marque.
- **Un seul abonnement** : les paiements en attente du client sont fermés avant d'en ouvrir un autre ;
  un client déjà abonné est envoyé vers son espace Stripe.
- **Suppression du compte** : paiements en attente fermés, abonnements annulés sans remboursement, puis
  compte effacé. Au moindre échec chez Stripe, rien n'est effacé. La fiche client et les factures
  restent chez Stripe pour la comptabilité.

## Hors périmètre

Essai gratuit, codes promo, remboursements, offre Business, TVA (Stripe Tax).
