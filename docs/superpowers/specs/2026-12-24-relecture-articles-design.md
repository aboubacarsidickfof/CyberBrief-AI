# Phase 7, tranche 1 : relecture et publication des articles

## Intention

Permettre à un administrateur de relire, corriger puis publier ou rejeter les articles que l'IA prépare en `pending_review`. Rien ne le permet aujourd'hui.

## Décisions validées

- Un article peut être publié en français seulement ; le site anglais l'affiche alors comme version originale. Les traductions viendront en tranche 3.
- Accès par `/fr/admin` et `/en/admin`, avec un lien dans le tableau de bord visible des seuls administrateurs.
- Liste : articles à relire par défaut, filtres par statut et criticité, recherche.
- Fiche : source d'origine à côté du texte de l'IA ; textes, catégories, criticité et accès Premium modifiables.
- Actions : enregistrer, publier (avec confirmation), rejeter (avec motif), dépublier. Le validateur et la date sont enregistrés.
- Droits revérifiés et action tracée à chaque fois ; en cas de modification simultanée, le second est prévenu sans rien écraser.
- Le premier administrateur est nommé par une procédure documentée, exécutée par le propriétaire du projet.

## Hors périmètre

Suppression définitive, publication en lot, création manuelle d'articles, traductions, sources, journaux et utilisateurs.

## Approches

1. **Server Actions, écriture avec la session de l'administrateur (retenue)** : la RLS reste active en plus du contrôle applicatif. `service_role` ne sert qu'à `admin_logs`. Aucune migration.
2. **Fonction SQL transactionnelle** : article et journal atomiques, mais migration à appliquer sur la base hébergée.
3. **Tout en `service_role`** : plus simple, mais contourne la RLS.

## Choix faits pendant la conception

- **Langue réelle** : `articles.original_locale` est la langue de la source, or l'IA rédige toujours en français. La langue affichée est donc `fr` sauf traduction publiée ; sinon un article issu d'une source anglaise passerait pour de l'anglais.
- **Transitions** : `draft`/`pending_review` → enregistrer, publier, rejeter ; `published` → enregistrer, dépublier ; `rejected`/`archived` → remettre en relecture. Enregistrer un article publié revaut validation.
- **Journal d'abord** : l'entrée `admin_logs` est écrite avant la modification ; sans trace possible, l'action est refusée. Si la modification n'aboutit pas, l'entrée est annotée (`outcome`), jamais supprimée.
- **Conflit** : `updated_at` sert de version, vérifiée dans le `UPDATE`.
- **Listes** : une ligne par élément ; glossaire et références au format `texte | valeur`. Une ligne mal formée est signalée, jamais ignorée.
