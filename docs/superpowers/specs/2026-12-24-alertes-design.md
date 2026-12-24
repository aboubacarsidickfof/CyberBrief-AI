# Phase 8, tranche 3 : alertes sur le site

## Intention

Prévenir le lecteur, sur le site, quand un article publié correspond à ce qu'il surveille.

## Comportement

- **Alertes** : nom, catégories, mots-clés, criticité minimale ; au moins un critère. Modifiables, mises en pause, supprimées.
- **Correspondance** : tous les critères renseignés ; une catégorie active et un mot-clé suffisent parmi ceux choisis. Mots entiers du titre et du résumé français, sans accents ni majuscules.
- **Notifications** : articles repérés, avec le nom de l'alerte. Lues à l'ouverture, une par une ou toutes ; supprimables.
- **Cloche** dans l'en-tête, avec le nombre de non lues, calculé au chargement des pages.
- **Limite** : 3 alertes pour un compte gratuit, 20 pour Pro, Business et Admin, en pause comprises.

## Envoi

`notify_article_alerts(article_id)`, réservée à `service_role`, est appelée après la publication, une fois les catégories enregistrées.

- **Une fois par article** : `article_alert_runs` garde la trace de l'envoi. Une correction, une republication ou une notification supprimée ne préviennent pas de nouveau.
- **Échec** : l'article reste publié, l'administrateur est averti, enregistrer de nouveau relance l'envoi.
- Les alertes créées après la publication ne sont pas concernées.
- Un article Premium ne prévient pas un compte gratuit ; un article dépublié disparaît de la liste et du compteur.
- Les notifications de plus de 90 jours sont effacées à l'envoi suivant.

## Approches écartées

- **Déclencheur sur `articles`** : les catégories sont écrites après l'article.
- **Calcul à la lecture** : suivi des lectures et compteur trop complexes.

## Confidentialité

Les administrateurs ne lisent plus les notifications des autres, oubliées par la migration `20261224170000`.

## Hors périmètre

E-mails, résumés et fréquence (Phase 9), push (Phase 10), API `/me/alerts`.
