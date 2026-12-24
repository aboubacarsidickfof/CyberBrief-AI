# Phase 7, tranche 2 : sources et suivi

## Intention

Gérer les sources sans SQL et voir, au même endroit, ce que l'automatisation et l'IA ont fait, raté et coûté.

## Décisions validées

- Trois onglets d'administration : Articles, Sources, Suivi.
- **Sources** : liste (type, fiabilité, état, dernière réception, échecs sur 30 jours), ajout, modification, activation. Pas de suppression. L'identifiant (`slug`) est figé après création : n8n s'en sert.
- **Suivi** : coût IA du mois face au plafond (alerte à 80 %), éléments reçus (échecs et blocages d'abord), analyses IA en échec, journaux n8n.
- Le workflow n8n fourni envoie un journal par exécution.

## Hors périmètre

Relance manuelle (n8n renvoie déjà les éléments), modification du plafond depuis le site, utilisateurs, catégories, abonnements, traductions.

## Approches pour le coût mensuel

1. **Lecture par pages (retenue)** : aucune migration ; le plafond n'est plus faussé par la limite de lignes de l'API (1 000 par défaut sur Supabase).
2. **Fonction SQL de somme** : une seule requête, mais une migration à appliquer sur la base hébergée.

## Choix faits pendant la conception

- Une lecture incomplète des coûts vaut échec : l'analyse est refusée, le suivi affiche « indisponible ».
- `feed_url` et `gmail_label` ne sont pas lisibles par un client, même admin (droits par colonne) : la fiche les lit avec `service_role`, après contrôle du rôle. L'écriture garde la session de l'administrateur (RLS).
- La dernière réception vient de `ingest_items` : `sources.last_fetched_at` n'est jamais renseigné.
- Le segment d'URL est le même dans les deux langues : `/admin/sources`, `/admin/monitoring`.
- Dans n8n, un élément refusé n'interrompt plus l'exécution : sinon le journal ne partirait pas en cas d'échec.
