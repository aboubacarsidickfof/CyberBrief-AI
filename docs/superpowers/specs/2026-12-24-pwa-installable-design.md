# Site installable et écran hors connexion (Phase 10, tranche 1)

Approuvé le 24 décembre 2026.

## But

Installer CyberBrief AI comme une application, et remplacer l'erreur du navigateur quand le site est injoignable. C'est aussi le préalable des notifications sur l'appareil (tranche 2), que l'iPhone réserve aux sites installés.

## Décisions

- **Manifeste** : un seul, en français ; `start_url` vaut `/`, que le proxy envoie vers la langue du lecteur.
- **Service worker** (`/sw.js`) : il ne gère que l'ouverture d'une page. Si le réseau échoue, il renvoie une page de secours contenue dans le script lui-même, en français ou en anglais selon l'adresse. **Aucun cache** : ni article, ni compte, ni contenu Premium ne peut rester sur l'appareil.
- **Installation** : une carte dans les Réglages, avec un bouton quand le navigateur le permet, sinon les étapes propres à l'appareil. Elle disparaît une fois l'application installée. L'invitation automatique du navigateur est retenue.
- Enregistrement en production seulement, pour ne pas gêner le développement.

## Écarté

- **`serwist`** : une dépendance pour gérer un cache que nous ne voulons pas.
- **`experimental.useOffline` de Next.js** : expérimental, et il rejoue seul les envois de formulaire.
- **Lecture hors connexion** : un article gardé sur l'appareil peut avoir été corrigé ou dépublié depuis.
