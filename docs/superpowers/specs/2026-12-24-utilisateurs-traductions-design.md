# Phase 7, tranche 3 : utilisateurs, catégories, traductions

## Intention

Terminer l'administration : gérer les rôles et les catégories, publier les articles en anglais, et fermer l'accès direct à l'analyse approfondie.

## Décisions validées

- **Faille** : `deep_analysis` devient illisible par un client (`anon`, `authenticated`) ; le serveur la fournit aux rôles Pro, Business et Admin.
- **Utilisateurs** : liste, recherche par nom ou e-mail, filtre par rôle, changement de rôle confirmé. Personne ne modifie son propre rôle.
- **Abonnements** : offre et statut en lecture seule sur la fiche utilisateur. Seul le rôle ouvre l'accès ; Stripe arrive en Phase 9.
- **Catégories** : ajout, textes FR/EN, ordre, activation. Identifiant figé, pas de suppression.
- **Traductions anglaises** : brouillon par l'IA à la demande, compté dans le plafond, relu à côté du français puis publié. Signalée si le français change ensuite.

## Hors périmètre

Suspension ou suppression de comptes, invitations, paiements, traduction automatique sans relecture.

## Approches pour la faille

1. **Droits par colonne et lecture serveur (retenue)** : la base refuse, quel que soit l'appelant.
2. **Marquer Premium tout article avec analyse approfondie** : sans migration, mais l'article entier disparaît pour les non-abonnés.
3. **Table séparée** : plus net, mais migration des données et réécriture de la relecture.

## Choix faits pendant la conception

- `search_vector` contenait aussi le texte de l'analyse approfondie : il est reconstruit sans elle, sinon il la divulguerait.
- Deux migrations : les ajouts, puis la fermeture. La seconde exige le nouveau code.
- La recherche par e-mail passe par une fonction SQL réservée aux administrateurs (`admin_list_users`) : l'API Auth ne sait pas chercher.
- La fraîcheur d'une traduction se mesure par une empreinte du texte français, pas par une date : dépublier un article change sa date sans changer son texte.
- Un brouillon IA n'est accepté que complet : mêmes champs, mêmes nombres d'éléments, mêmes identifiants CVE que le français.
- Préparer une traduction publiée est refusé : il faut d'abord la dépublier.
- Les libellés des références restent dans leur langue d'origine.
