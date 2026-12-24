# Notifications sur l'appareil (Phase 10, tranche 2)

Approuvé le 24 décembre 2026.

## But

Prévenir un lecteur sur son téléphone ou son ordinateur quand un article correspond à ses alertes, même site fermé.

## Réglage

- Une carte dans **Alertes**, propre à l'appareil. L'autorisation n'est demandée qu'au clic. Dix appareils par compte ; au-delà, le plus ancien est remplacé.
- L'abonnement est lié à la session : se déconnecter, ou changer de mot de passe, l'arrête. Sur un appareil partagé, l'ancien compte ne reçoit plus rien.
- iPhone : le site doit d'abord être installé ; la carte le dit.

## Envoi

- Même appel n8n que les e-mails, toutes les 15 minutes, avant eux. Une notification par appareil et par passage, qui regroupe les articles.
- Revérifiés à l'envoi : session, compte, publication, droit Premium, notification non lue, moins de 24 heures.
- Web Push n'a pas de clé d'idempotence : le même identifiant sert d'étiquette, donc une reprise remplace la première au lieu de s'ajouter.
- Appareil disparu (404, 410) : abonnement effacé. Service en panne : nouvel essai après 10 minutes, sans bloquer les autres.

## Protections

- Contenu chiffré pour l'appareil. Adresses d'envoi limitées à Google, Mozilla, Apple et Microsoft, vérifiées sur l'URL analysée, à l'inscription et à l'envoi ; aucune redirection suivie.
- Adresses et clés d'appareil illisibles par les clients et les administrateurs.

## Écarté

- **Chiffrement écrit à la main** : `web-push` est éprouvé et ne tire que peu de dépendances.
- **Envoi pendant la publication** : ralentirait l'administrateur et demanderait quand même une reprise.

## Hors périmètre

Notifications pour la newsletter, heures de silence, choix d'une fréquence.
