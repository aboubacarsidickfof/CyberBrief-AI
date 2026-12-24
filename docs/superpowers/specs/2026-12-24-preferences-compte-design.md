# Phase 8, tranche 2 : préférences et compte

## Intention

Laisser le lecteur régler son compte, suivre les sujets qui l'intéressent et partir quand il le veut.

## Comportement

- **Réglages** : nom affiché et langue. La langue vaut pour les adresses sans préfixe, sur l'appareil où elle est enregistrée puis à chaque connexion ; un lien déjà ouvert ne change jamais de langue.
- **Catégories suivies** : cases à cocher dans les réglages, bouton « Suivre » sur chaque page de catégorie.
- **Ma veille** : derniers articles des catégories suivies. Une catégorie désactivée n'y compte plus, sans être oubliée.
- **Suppression du compte** : immédiate et définitive, mot de passe ressaisi.

## Règles de suppression

- Rôle relu en base : refusée à un administrateur, ainsi que si la lecture échoue.
- Refusée si le compte a validé un article ou une traduction (`on delete restrict`) : le validateur d'un contenu publié est conservé.
- `service_role` sert au contrôle des validations et à la suppression, après vérification du mot de passe.
- Tout ce qui référence le compte est effacé en cascade. Le journal d'administration garde l'identifiant technique, sans nom ni e-mail.
- Phase 9 : annuler l'abonnement Stripe avant de supprimer un compte payant.

## Confidentialité

La migration `20261224170000` retire aux administrateurs la lecture des favoris, de l'historique, des catégories suivies et des alertes des autres. Aucun écran ne s'en sert : elle s'applique à tout moment.

## Approches écartées

- **Délai de 30 jours** : demande une tâche programmée et conserve des données dont la personne ne veut plus.
- **Anonymiser un ancien validateur** : fausserait la preuve de validation humaine.

## Hors périmètre

Réglages d'e-mails et de fréquence, changement d'adresse (Phase 9) ; alertes (tranche 3).
