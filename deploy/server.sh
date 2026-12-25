#!/usr/bin/env bash
#
# CyberBrief AI sur un serveur personnel (Ubuntu ou Debian, avec Docker).
# Guide : docs/SERVEUR.md
#
#   sudo deploy/server.sh install            première installation
#   sudo deploy/server.sh apply              après un changement de réglage
#   sudo deploy/server.sh update             nouvelle version du site
#   sudo deploy/server.sh backup             sauvegarde immédiate
#   sudo deploy/server.sh restore <fichier>  retour à une sauvegarde
#   sudo deploy/server.sh status             état du site

set -euo pipefail
umask 077

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$HERE")"
BACKUPS="$HERE/backups"
KEEP=14
DATABASES=(cyberbrief n8n)

say() { printf '%s\n' "$*"; }
fail() {
  printf '✗ %s\n' "$*" >&2
  exit 1
}

compose() {
  docker compose --project-directory "$HERE" -f "$HERE/compose.yml" "$@"
}

in_base() { compose exec -T base "$@"; }
sql() { in_base psql -U postgres -v ON_ERROR_STOP=1 -qAtc "$1"; }
secret() { od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; }

# Lit une valeur de deploy/.env sans l'exécuter.
setting() { sed -n "s/^$1=//p" "$HERE/.env" | head -n 1; }

require_installed() {
  [[ -f "$HERE/.env" && -f "$HERE/.env.site" ]] ||
    fail "Le site n'est pas installé : lancez d'abord deploy/server.sh install."
}

check_machine() {
  docker compose version >/dev/null 2>&1 ||
    fail "Docker est absent : voir docs/SERVEUR.md, partie 2."
  docker info >/dev/null 2>&1 || fail "Docker est installé mais arrêté : sudo systemctl start docker"

  local memory disk
  memory=$(awk '/^(MemTotal|SwapTotal):/ { total += $2 } END { print int(total / 1024) }' /proc/meminfo)
  ((memory >= 2800)) ||
    fail "Mémoire insuffisante : ${memory} Mo avec le swap, il en faut 3000. Voir docs/SERVEUR.md, partie 2."
  disk=$(df -Pm "$HERE" | awk 'NR == 2 { print $4 }')
  ((disk >= 8000)) || fail "Disque presque plein : ${disk} Mo libres, il en faut 8000."
}

check_ports() {
  local port used only bind="${SITE_BIND:-}"
  for port in 80 443 3000 5678; do
    # Caddy limité à une adresse : les autres peuvent être prises.
    only=""
    if [[ "$port" == 80 || "$port" == 443 ]]; then only="${bind#bind }"; fi
    used="$(ss -Hltnp "sport = :$port" |
      awk -v only="$only" 'only == "" || index($4, only ":") == 1 || $4 ~ /^(0\.0\.0\.0|\*|\[::\]):/')"
    if [[ -n "$used" ]]; then
      say "$used" >&2
      fail "Le port $port est déjà utilisé sur ce serveur, par le programme ci-dessus."
    fi
  done
}

write_settings() {
  local domain="${SITE_DOMAIN:-}" site_password automation
  if [[ -z "$domain" ]]; then
    read -rp "Nom de domaine du site (exemple : monsite.fr) : " domain
  fi
  domain="${domain,,}"
  [[ "$domain" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$ ]] ||
    fail "Nom de domaine invalide : sans https:// ni /, par exemple monsite.fr"
  getent ahosts "$domain" >/dev/null ||
    say "• $domain ne mène encore à aucun serveur : le HTTPS attendra que ce soit réglé."

  site_password="$(secret)"
  automation="$(secret)"

  # Écrits ensemble : une installation interrompue ne laisse pas un fichier seul.
  cat >"$HERE/.env.site.tmp" <<EOF
# Réglages du site. Après un changement : sudo deploy/server.sh apply
# Une valeur qui contient \$, # ou des espaces s'écrit entre apostrophes : 'valeur'
NEXT_PUBLIC_APP_URL=https://$domain
DATABASE_URL=postgresql://cyberbrief_app:$site_password@base:5432/cyberbrief
DATABASE_PRIVATE_NETWORK=1
AUTH_SECRET=$(secret)
AUTOMATION_WEBHOOK_SECRET=$automation

# E-mails : sans eux, personne ne peut s'inscrire (DEPLOYMENT.md § 4.11).
RESEND_API_KEY=
EMAIL_FROM=

# Analyses et traductions IA, facultatif.
OPENAI_API_KEY=

# Abonnements, facultatif (DEPLOYMENT.md § 4.10).
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_PRO_PRODUCT_ID=

# Notifications sur l'appareil, facultatif (DEPLOYMENT.md § 4.13).
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=

# Pages légales, affichées sur le site. LEGAL_HOST : le loueur de ce serveur.
LEGAL_NAME=
LEGAL_ADDRESS=
LEGAL_EMAIL=
LEGAL_COUNTRY=
LEGAL_HOST=
LEGAL_DIRECTOR=
LEGAL_REGISTRATION=
LEGAL_PHONE=
LEGAL_AUTHORITY=
LEGAL_MEDIATOR=
EOF
  cat >"$HERE/.env.tmp" <<EOF
# Réglages du serveur, créés par deploy/server.sh. Ne pas modifier les secrets.
SITE_DOMAIN=$domain
SITE_TLS=${SITE_TLS:-}
# Une seule adresse pour le site, par exemple : bind 203.0.113.7
SITE_BIND=${SITE_BIND:-}
TIMEZONE=$(cat /etc/timezone 2>/dev/null || echo Europe/Paris)
POSTGRES_PASSWORD=$(secret)
SITE_DATABASE_PASSWORD=$site_password
N8N_DATABASE_PASSWORD=$(secret)
N8N_ENCRYPTION_KEY=$(secret)
AUTOMATION_WEBHOOK_SECRET=$automation
CYBERBRIEF_SOURCE_SLUG=cert-fr
EOF
  mv "$HERE/.env.site.tmp" "$HERE/.env.site"
  mv "$HERE/.env.tmp" "$HERE/.env"
}

# Sauvegarde chaque nuit, rattrapée au démarrage si le serveur était éteint.
schedule_backups() {
  if ! command -v systemctl >/dev/null; then
    say "• Pas de systemd : programmez vous-même deploy/server.sh backup chaque nuit."
    return
  fi
  cat >/etc/systemd/system/cyberbrief-backup.service <<EOF
[Unit]
Description=Sauvegarde de CyberBrief AI
Requires=docker.service
After=docker.service

[Service]
Type=oneshot
ExecStart="$HERE/server.sh" backup
EOF
  cat >/etc/systemd/system/cyberbrief-backup.timer <<EOF
[Unit]
Description=Sauvegarde de CyberBrief AI chaque nuit

[Timer]
OnCalendar=*-*-* 03:15:00
Persistent=true

[Install]
WantedBy=timers.target
EOF
  chmod 644 /etc/systemd/system/cyberbrief-backup.{service,timer}
  systemctl daemon-reload
  systemctl enable --now cyberbrief-backup.timer >/dev/null 2>&1
}

# Construit avant de toucher au site : en cas d'échec, l'ancien continue.
deploy() {
  # Ces deux valeurs viennent de deploy/.env, pas de la session en cours.
  unset SITE_TLS SITE_BIND
  SITE_SETTINGS="$(sha256sum "$HERE/.env.site" | cut -d ' ' -f 1)"
  export SITE_SETTINGS
  say "Construction du site (plusieurs minutes)…"
  compose build --pull site
  compose up -d --wait base
  compose run --rm preparation
  if ! compose up -d --wait --remove-orphans; then
    compose logs --tail 30 site caddy n8n >&2
    fail "Un service n'a pas démarré : son journal est ci-dessus."
  fi
  # Caddyfile et réglages de Caddy : relus au démarrage seulement.
  compose restart caddy
  docker image prune -f --filter label=cyberbrief=site >/dev/null
  say "Le site tourne : https://$(setting SITE_DOMAIN)"
}

install_site() {
  check_machine
  if [[ -f "$HERE/.env" && -f "$HERE/.env.site" ]]; then
    say "Réglages déjà présents : ils sont gardés."
  else
    [[ ! -e "$HERE/.env" && ! -e "$HERE/.env.site" ]] ||
      fail "Il manque un des deux fichiers deploy/.env et deploy/.env.site : remettez-le depuis une sauvegarde."
    check_ports
    write_settings
  fi
  deploy
  schedule_backups
}

update_site() {
  require_installed
  check_machine
  backup
  # Avec le compte propriétaire du dossier, que Git accepte.
  (
    umask 022
    runuser -u "$(stat -c %U "$ROOT")" -- git -C "$ROOT" pull --ff-only
  )
  # Ce fichier vient peut-être de changer : la suite est lue dans le nouveau.
  exec "$HERE/server.sh" apply
}

backup() {
  require_installed
  local name work database
  name="cyberbrief-$(date +%Y%m%d-%H%M%S)"
  mkdir -p "$BACKUPS"
  work="$(mktemp -d "$BACKUPS/.en-cours-XXXXXX")"
  # shellcheck disable=SC2064
  trap "rm -rf -- '$work'" EXIT

  for database in "${DATABASES[@]}"; do
    in_base pg_dump -U postgres --format=custom "$database" >"$work/$database.dump"
    in_base pg_restore --list <"$work/$database.dump" >/dev/null
  done
  cp "$HERE/.env" "$HERE/.env.site" "$work/"
  tar -cf "$work/archive" -C "$work" .env .env.site "${DATABASES[@]/%/.dump}"
  mv "$work/archive" "$BACKUPS/$name.tar"
  chown -R --reference="$ROOT" "$BACKUPS"
  rm -rf -- "$work"
  trap - EXIT

  # Seules les plus récentes sont gardées ; les autres fichiers ne sont pas touchés.
  find "$BACKUPS" -maxdepth 1 -type f -name 'cyberbrief-????????-??????.tar' | sort -r |
    tail -n "+$((KEEP + 1))" | while read -r old; do rm -- "$old"; done
  say "Sauvegarde créée : $BACKUPS/$name.tar"
}

restore() {
  require_installed
  local file="${1:-}" confirmed="${2:-}" work database answer
  [[ -f "$file" ]] || fail "Indiquez une sauvegarde, par exemple : $BACKUPS/cyberbrief-….tar"
  file="$(realpath "$file")"

  if [[ "$confirmed" != "--yes" ]]; then
    say "Les données actuelles seront remplacées par celles de $(basename "$file")."
    say "Elles sont d'abord sauvegardées. Le site s'arrête pendant l'opération."
    read -rp "Écrivez RESTAURER pour continuer : " answer
    [[ "$answer" == "RESTAURER" ]] || fail "Rien n'a été modifié."
  fi

  work="$(mktemp -d)"
  tar -xf "$file" -C "$work" "${DATABASES[@]/%/.dump}" || fail "Sauvegarde illisible. Rien n'a été modifié."
  backup
  # shellcheck disable=SC2064
  trap "rm -rf -- '$work'" EXIT

  # Remplies à côté : une sauvegarde abîmée ne remplace jamais les vraies données.
  for database in "${DATABASES[@]}"; do
    sql "drop database if exists ${database}_retour"
    sql "create database ${database}_retour template template0 encoding 'UTF8'"
    in_base pg_restore -U postgres --exit-on-error -d "${database}_retour" <"$work/$database.dump" ||
      fail "Sauvegarde abîmée. Les données actuelles n'ont pas changé."
  done

  compose stop site n8n
  for database in "${DATABASES[@]}"; do
    sql "drop database if exists $database with (force)"
    sql "alter database ${database}_retour rename to $database"
  done
  sql "alter database n8n owner to n8n"
  compose run --rm preparation
  compose up -d --wait
  say "Données restaurées depuis $(basename "$file")."
}

status() {
  require_installed
  local domain last problems=0
  domain="$(setting SITE_DOMAIN)"
  compose ps --format 'table {{.Service}}\t{{.Status}}'
  if curl -fsS -m 10 http://127.0.0.1:3000/api/v1/health >/dev/null; then
    say "✓ Le site répond sur le serveur."
  else
    say "✗ Le site ne répond pas : deploy/server.sh apply"
    problems=1
  fi
  if curl -fsS -m 10 "https://$domain/api/v1/health" >/dev/null; then
    say "✓ https://$domain répond."
  else
    say "✗ https://$domain ne répond pas : vérifiez le nom de domaine et les ports 80 et 443."
    problems=1
  fi
  mkdir -p "$BACKUPS"
  last="$(find "$BACKUPS" -maxdepth 1 -name 'cyberbrief-*.tar' -mmin -2880 | sort | tail -n 1)"
  if [[ -n "$last" ]]; then
    say "✓ Dernière sauvegarde : $(basename "$last")"
  else
    say "✗ Aucune sauvegarde depuis deux jours : sudo journalctl -u cyberbrief-backup"
    problems=1
  fi
  df -Ph "$HERE" | awk 'NR == 2 { print "• Disque utilisé : " $5 ", libre : " $4 }'
  return "$problems"
}

main() {
  ((EUID == 0)) || fail "Lancez cette commande avec sudo."
  # Deux opérations en même temps se gêneraient. Gardé par « exec » pendant update.
  if [[ "${1:-}" != "status" && -z "${CYBERBRIEF_LOCKED:-}" ]]; then
    exec 9>/run/lock/cyberbrief.lock
    flock -n 9 || fail "Une autre opération est en cours : réessayez dans quelques minutes."
    export CYBERBRIEF_LOCKED=1
  fi

  case "${1:-}" in
    install) install_site ;;
    apply)
      require_installed
      check_machine
      deploy
      ;;
    update) update_site ;;
    backup) backup ;;
    restore) restore "${@:2}" ;;
    status) status ;;
    *) sed -n '3,12s/^# \{0,1\}//p' "${BASH_SOURCE[0]}" ;;
  esac
}

main "$@"
