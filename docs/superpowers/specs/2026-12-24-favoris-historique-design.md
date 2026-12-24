# Phase 8, tranche 1 : favoris et historique de lecture

## Intention

Donner au lecteur connecté un espace utile : retrouver ce qu'il a enregistré et ce qu'il a lu.

## Comportement

- **Favoris** : bouton sur la fiche d'article. Non connecté, il mène à la connexion puis revient à l'article.
- **Historique** : un article y entre après 10 secondes d'affichage réel (onglet visible). Une relecture met la date à jour. Le lecteur retire une ligne ou efface tout, après confirmation.
- **Tableau de bord** : 3 derniers favoris, 3 dernières lectures, compte et session. Une page complète et paginée pour chaque liste, avec des adresses FR et EN.
- **Article dépublié ou inaccessible** : masqué des listes par la RLS, il revient si l'accès est rétabli.

## Règles

- Aucune migration : tables et politiques de la Phase 3.
- Lectures et écritures avec la session du lecteur, jamais `service_role`. Chaque requête filtre aussi sur `user_id` : la RLS laisse un administrateur lire les lignes des autres.
- L'identité vient de la session, jamais du formulaire. Un article n'est ajouté que si le lecteur peut le voir publié.

## Approches

- **Enregistrer la lecture au rendu serveur** : écarté, le préchargement et les ouvertures par erreur compteraient.
- **Signal du navigateur après 10 secondes** : retenu.
- **Suivre la progression de lecture** : écarté, la colonne `progress` reste vide.

## Hors périmètre

Préférences, catégories suivies, suppression du compte (tranche 2) ; alertes et notifications (tranche 3) ; e-mails (Phase 9).
