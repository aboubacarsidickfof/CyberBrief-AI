# Installer CyberBrief AI sur son serveur

Pour un serveur loué (VPS ou dédié) sous **Ubuntu ou Debian**. Tout tient dessus : le site, PostgreSQL, n8n et le HTTPS. Vercel et un hébergeur de base ne servent alors à rien.

| Élément    | Joignable depuis internet                      |
| ---------- | ---------------------------------------------- |
| Caddy      | Oui, ports 80 et 443, HTTPS automatique        |
| Le site    | Seulement à travers Caddy                      |
| n8n        | Non : par un tunnel SSH, depuis votre poste    |
| PostgreSQL | Non : aucun port, et aucun accès vers internet |

Les commandes se lancent **sur le serveur**, sauf mention contraire. Ne donnez jamais votre mot de passe, votre clé SSH ni le contenu de `deploy/.env` et `deploy/.env.site`.

## 1. Ce qu'il faut

- [ ] 3 Go de mémoire, swap compris, et 8 Go de disque libres.
- [ ] Les ports 80 et 443 libres : aucun autre site sur ce serveur.
- [ ] Un nom de domaine, avec un enregistrement `A` vers l'adresse IPv4 du serveur. N'ajoutez un `AAAA` que si l'IPv6 du serveur fonctionne.

> Le site impose HTTPS à ce domaine **et à tous ses sous-domaines** pendant deux ans.

## 2. Préparer le serveur

Mises à jour, puis Docker avec [son script officiel](https://docs.docker.com/engine/install/) :

```bash
sudo apt update && sudo apt full-upgrade -y
sudo apt install -y git curl
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh
```

Moins de 3 Go de mémoire ? Ajouter 2 Go de swap :

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

Pare-feu. **La ligne SSH d'abord**, sinon vous perdez l'accès au serveur. Si votre SSH n'utilise pas le port 22, remplacez `OpenSSH` par `votre-port/tcp` :

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443
sudo ufw enable
```

Si votre loueur a aussi un pare-feu dans son espace client, ouvrez-y les ports 80 et 443.

## 3. Installer

```bash
git clone https://github.com/aboubacarsidickfof/CyberBrief-AI.git
cd CyberBrief-AI
sudo deploy/server.sh install
```

La commande demande le nom de domaine, crée tous les mots de passe, construit le site (plusieurs minutes), applique les migrations et programme une sauvegarde chaque nuit. Elle finit par « Le site tourne ». En cas d'arrêt, corriger ce qu'elle indique et la relancer : elle garde ce qui est fait.

```bash
sudo deploy/server.sh status
```

## 4. Régler les services

```bash
sudo nano deploy/.env.site
sudo deploy/server.sh apply
```

- [ ] **Resend**, sans quoi personne ne peut s'inscrire : `RESEND_API_KEY` et `EMAIL_FROM` ([DEPLOYMENT.md](../DEPLOYMENT.md) § 4.11).
- [ ] **Pages légales** : les cinq premières valeurs `LEGAL_`. `LEGAL_HOST` est le loueur du serveur.
- [ ] Facultatif : OpenAI, Stripe (§ 4.10), notifications (§ 4.13).

Une valeur qui contient des espaces, `$` ou `#` s'écrit entre apostrophes : `EMAIL_FROM='CyberBrief AI <alertes@monsite.fr>'`. Si un réglage est incomplet, `apply` s'arrête, le nomme et laisse l'ancien site en marche.

Les tests de [MISE-EN-LIGNE.md](MISE-EN-LIGNE.md), à partir de la partie 6, s'appliquent ensuite.

## 5. Devenir administrateur

S'inscrire sur le site et confirmer l'adresse, puis ouvrir la base :

```bash
sudo docker compose --project-directory deploy -f deploy/compose.yml exec base psql -U postgres cyberbrief
```

Coller la requête de [DEPLOYMENT.md](../DEPLOYMENT.md) § 4.7 avec votre adresse, puis `\q` pour sortir.

## 6. Ouvrir n8n

**Sur votre ordinateur**, garder cette commande ouverte :

```powershell
ssh -L 5678:127.0.0.1:5678 utilisateur@adresse-du-serveur
```

Ouvrir `http://localhost:5678` dans Chrome ou Firefox et créer le compte propriétaire. Importer ensuite les fichiers de `automation/n8n/`, les essayer, puis les activer ([guide](../automation/n8n/README.md) § 4). Le secret et l'adresse du site y sont déjà réglés.

## 7. Sauvegardes

Chaque nuit à 3 h 15, heure du serveur. Les 14 dernières sont gardées dans `deploy/backups/`. Chacune contient les deux bases **et tous les secrets** : à ranger comme un mot de passe.

- [ ] **Une fois par semaine au moins, en copier une ailleurs** : si le serveur est perdu, celles qu'il contient le sont aussi. Sur votre ordinateur, avec le compte qui a installé le site :

```powershell
scp utilisateur@adresse-du-serveur:CyberBrief-AI/deploy/backups/NOM-DU-FICHIER.tar .
```

Revenir à une sauvegarde. Les données actuelles sont sauvegardées avant d'être remplacées :

```bash
sudo deploy/server.sh restore deploy/backups/NOM-DU-FICHIER.tar
```

Sur un **nouveau serveur** : refaire la partie 2, cloner le projet, puis remettre d'abord les réglages :

```bash
sudo tar -xf NOM-DU-FICHIER.tar -C deploy .env .env.site
sudo deploy/server.sh install
sudo deploy/server.sh restore NOM-DU-FICHIER.tar
```

## 8. Mettre à jour

```bash
sudo deploy/server.sh update
```

Sauvegarde, récupère la dernière version de `main`, la construit, applique les migrations et redémarre. Le site s'interrompt quelques secondes. Si la construction échoue, l'ancienne version continue.

Le système se met à jour à part, une fois par mois : `sudo apt update && sudo apt full-upgrade`, puis `sudo reboot`. Tout redémarre seul. PostgreSQL, Caddy et n8n changent de version avec le projet, dans `deploy/compose.yml`. Ne passez pas PostgreSQL à une autre version majeure sans sauvegarde et restauration.

## 9. En cas de problème

| Problème                 | À faire                                                                                                                |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Le HTTPS ne marche pas   | Le domaine doit mener au serveur, ports 80 et 443 ouverts. Caddy réessaie seul.                                        |
| Lire un journal          | `sudo docker compose --project-directory deploy -f deploy/compose.yml logs --tail 50 site` (ou `caddy`, `n8n`, `base`) |
| La sauvegarde échoue     | `sudo journalctl -u cyberbrief-backup`                                                                                 |
| Disque plein             | `sudo docker builder prune` libère les restes de construction, sans toucher aux données                                |
| « Mémoire insuffisante » | Ajouter du swap, partie 2                                                                                              |

> **Ne lancez jamais** `docker compose down -v` ni `docker volume prune -a` : ces commandes effacent les bases.
