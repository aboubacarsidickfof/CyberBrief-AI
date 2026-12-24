# Limitation des abus (Phase 11, tranche 1)

Approuvé le 24 décembre 2026.

## Limites

| Action                                 | Limite                                                                      |
| -------------------------------------- | --------------------------------------------------------------------------- |
| Connexion, mot de passe de suppression | 10 échecs en 15 min par adresse IP et e-mail ; 50 en 15 min par adresse IP  |
| Inscription                            | 5 par heure et par adresse IP                                               |
| Mot de passe oublié                    | 5 par heure et par adresse IP ; 3 par heure et par e-mail, sans le signaler |
| API publique de lecture                | 120 requêtes par minute et par adresse IP                                   |

## Choix

- **Compteur dans Supabase** : partagé entre toutes les instances du site, sans service payant. Un compteur en mémoire serait remis à zéro à chaque instance.
- **Compter avant d'essayer**, puis rendre l'essai s'il aboutit : une rafale simultanée ne dépasse pas la limite.
- **La fenêtre part du premier essai** ; un essai refusé ne la prolonge pas.
- **E-mail et adresse IP combinés** pour la connexion : personne ne peut fermer le compte d'un autre.
- **Empreintes HMAC** seulement, jamais d'adresse IP ni d'e-mail en clair. Une adresse IPv6 compte par réseau /64.
- **Compteur en panne, lent ou adresse IP inconnue** : le site laisse passer.

## Hors périmètre

Appels directs au service d'authentification de Supabase avec la clé publique : seules ses propres limites s'appliquent. Attaques par saturation : rôle de l'hébergeur.
