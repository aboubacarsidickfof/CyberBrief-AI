#!/usr/bin/env bash
#
# Essai complet de deploy/server.sh, sur une machine Ubuntu JETABLE : installe
# tout, vérifie, sauvegarde, restaure. Lancé par GitHub, jamais sur le vrai serveur.
#
#   sudo ESSAI_JETABLE=1 tests/server/essai.sh

# Les fonctions ci-dessous sont lancées par « check ».
# shellcheck disable=SC2016,SC2317,SC2329
set -uo pipefail

[[ "${ESSAI_JETABLE:-}" == "1" && "$EUID" == "0" ]] || {
  echo "Réservé à une machine jetable, avec sudo et ESSAI_JETABLE=1." >&2
  exit 1
}

cd "$(dirname "$0")/../.." || exit 1
SERVER=deploy/server.sh
DOMAIN=cyberbrief.test
[[ ! -e deploy/.env && ! -e deploy/.env.site ]] || {
  echo "Refusé : le site est déjà installé ici." >&2
  exit 1
}

passed=0
failed=0
# Affiche un échec avec la fin de son journal, sur la page de résultat de GitHub.
report() {
  echo "::error::✗ $1%0A$(tail -n 25 "$2" | tail -c 3000 | sed 's/%/%25/g' | awk '{ printf "%s%%0A", $0 }')"
}
check() {
  local name="$1"
  shift
  if "$@" >/tmp/essai.log 2>&1; then
    passed=$((passed + 1))
    echo "✓ $name"
  else
    failed=$((failed + 1))
    report "$name" /tmp/essai.log
  fi
}
refuses() { ! "$@"; }
compose() { docker compose --project-directory deploy -f deploy/compose.yml "$@"; }
query() { compose exec -T base psql -U postgres -v ON_ERROR_STOP=1 -qAtc "$2" "$1"; }
finish() {
  echo "$passed/$((passed + failed)) contrôles réussis (serveur personnel, machine jetable)"
  ((failed == 0))
  exit
}

# --- Installation ----------------------------------------------------------------------

echo "127.0.0.1 $DOMAIN" >>/etc/hosts
check "nom de domaine invalide : refusé" refuses env SITE_DOMAIN="https://$DOMAIN/" "$SERVER" install
check "refus : aucun réglage écrit" test ! -e deploy/.env
check "sauvegarde sans installation : refusée" refuses "$SERVER" backup

# Certaines machines de GitHub ont un relais réseau sur 127.0.0.2:443.
if [[ -n "$(ss -Hltn 'sport = :443')" ]]; then
  echo "Port 443 partagé : Caddy est limité à 127.0.0.1 pour cet essai."
  check "port déjà pris : installation refusée" refuses env SITE_DOMAIN="$DOMAIN" "$SERVER" install
  check "port déjà pris : aucun réglage écrit" test ! -e deploy/.env
  export SITE_BIND="bind 127.0.0.1"
fi

# Certificat local : ce nom n'existe pas sur internet.
if ! SITE_DOMAIN="$DOMAIN" SITE_TLS="tls internal" "$SERVER" install 2>&1 | tee /tmp/installation.log; then
  report "installation" /tmp/installation.log
  exit 1
fi
authority=/usr/local/share/ca-certificates/cyberbrief-essai.crt
for _ in $(seq 20); do
  compose cp caddy:/data/caddy/pki/authorities/local/root.crt "$authority" 2>/dev/null && break
  sleep 1
done
update-ca-certificates >/dev/null 2>&1

page_ok() { [[ "$(curl -sS -o /dev/null -w '%{http_code}' "$1")" == "$2" ]]; }
check "accueil en HTTPS" page_ok "https://$DOMAIN/fr" 200
check "HTTP redirigé vers HTTPS" page_ok "http://$DOMAIN/fr" 308
check "plan du site : bonne adresse" bash -c "curl -sS https://$DOMAIN/sitemap.xml | grep -q https://$DOMAIN/fr"
check "site relié à la base" bash -c "curl -fsS https://$DOMAIN/api/v1/categories | grep -q '\"slug\"'"

# --- Cloisonnement ---------------------------------------------------------------------

private_ports() {
  ! ss -Hltn | awk '{ print $4 }' | grep -E ':(3000|5432|5678)$' | grep -v '^127\.0\.0\.1:'
}
check "base, site et n8n : rien d'ouvert à internet" private_ports
check "base : aucun port, même sur le serveur" bash -c "! ss -Hltn 'sport = :5432' | grep -q ."
check "base : pas d'accès à internet" refuses compose exec -T base timeout 5 bash -c '</dev/tcp/1.1.1.1/443'
check "réglages lisibles par l'administrateur seulement" \
  bash -c '[[ "$(stat -c %a deploy/.env deploy/.env.site | sort -u)" == "600" ]]'
check "site : lancé sans droits d'administration" \
  bash -c '[[ "$(docker run --rm cyberbrief-site id -u)" == "1000" ]]'
no_secret_in_image() {
  local name value history
  history="$(docker history --no-trunc cyberbrief-site)" || return 1
  for name in AUTH_SECRET AUTOMATION_WEBHOOK_SECRET; do
    value="$(sed -n "s/^$name=//p" deploy/.env.site)"
    [[ -n "$value" && "$history" != *"$value"* ]] || return 1
    # 1 : cherché partout, rien trouvé.
    docker run --rm cyberbrief-site grep -rqs "$value" /app
    [[ $? == 1 ]] || return 1
  done
}
check "aucun secret dans l'image du site" no_secret_in_image

# --- n8n -------------------------------------------------------------------------------

# Clés d'essai : elles rendent l'envoi des alertes disponible sans aucun service réel.
keys="$(docker run --rm cyberbrief-site node -e '
  const k = require("web-push").generateVAPIDKeys();
  console.log(`${k.publicKey} ${k.privateKey}`)')"
sed -i "s|^VAPID_PUBLIC_KEY=.*|VAPID_PUBLIC_KEY=${keys% *}|; s|^VAPID_PRIVATE_KEY=.*|VAPID_PRIVATE_KEY=${keys#* }|" deploy/.env.site
before="$(docker image inspect -f '{{.Id}}' cyberbrief-site)"
check "nouveau réglage appliqué" "$SERVER" apply
check "nouveau réglage : pages reconstruites" \
  test "$before" != "$(docker image inspect -f '{{.Id}}' cyberbrief-site)"

# Lancé à la main, n8n refuse un déclencheur horaire : lui seul est remplacé.
run_workflow() {
  jq '[. + {id: "essaiAlertes0001"} | .nodes |= map(
    if .type == "n8n-nodes-base.scheduleTrigger"
    then . + {type: "n8n-nodes-base.manualTrigger", typeVersion: 1, parameters: {}}
    else . end)]' automation/n8n/cyberbrief-alert-emails.json |
    compose exec -T n8n sh -c 'cat >/tmp/essai.json && n8n import:workflow --input=/tmp/essai.json' &&
    compose exec -T -e N8N_RUNNERS_BROKER_PORT=5690 n8n n8n execute --id=essaiAlertes0001
}
check "n8n : appel signé accepté par le site" run_workflow
check "n8n : son workflow est dans PostgreSQL" \
  bash -c "[[ \"\$(docker compose --project-directory deploy -f deploy/compose.yml exec -T base psql -U postgres -qAtc 'select count(*) from workflow_entity' n8n)\" == 1 ]]"

# --- Sauvegarde et restauration ----------------------------------------------------------

query cyberbrief "insert into public.sources (name, slug, kind, feed_url) values ('Essai', 'essai', 'rss', 'https://essai.example.test')"
has_source() { [[ "$(query cyberbrief "select count(*) from public.sources where slug = 'essai'")" == "$1" ]]; }
check "sauvegarde" "$SERVER" backup
archive="$(find deploy/backups -name 'cyberbrief-*.tar' | sort | tail -n 1)"
check "sauvegarde complète" bash -c "[[ \"\$(tar -tf '$archive' | sort | tr '\n' ' ')\" == '.env .env.site cyberbrief.dump n8n.dump ' ]]"

query cyberbrief "delete from public.sources where slug = 'essai'"
query n8n "delete from workflow_entity"
has_source 0 || echo "::error::la donnée d'essai n'a pas été supprimée"

mkdir /tmp/abimee && tar -xf "$archive" -C /tmp/abimee
size="$(stat -c %s /tmp/abimee/cyberbrief.dump)"
truncate -s "$((size * 6 / 10))" /tmp/abimee/cyberbrief.dump
check "sauvegarde d'essai vraiment abîmée" \
  test "$(stat -c %s /tmp/abimee/cyberbrief.dump)" -lt "$size"
tar -cf /tmp/abimee.tar -C /tmp/abimee .env .env.site cyberbrief.dump n8n.dump
sleep 1
check "sauvegarde abîmée : refusée" refuses "$SERVER" restore /tmp/abimee.tar --yes
check "sauvegarde abîmée : site et données intacts" bash -c "curl -fsS https://$DOMAIN/api/v1/categories | grep -q '\"slug\"'"
sleep 1
check "restauration sans confirmation : refusée" bash -c "! echo non | $SERVER restore '$archive'"
sleep 1
check "restauration" "$SERVER" restore "$archive" --yes
check "restauration : données du site revenues" has_source 1
check "restauration : workflow de n8n revenu" \
  bash -c "[[ \"\$(docker compose --project-directory deploy -f deploy/compose.yml exec -T base psql -U postgres -qAtc 'select count(*) from workflow_entity' n8n)\" == 1 ]]"
check "restauration : site relié à la base" bash -c "curl -fsS https://$DOMAIN/api/v1/categories | grep -q '\"slug\"'"

for index in $(seq 10 29); do touch -d '10 days ago' "deploy/backups/cyberbrief-202001$index-000000.tar"; done
check "sauvegarde de la nuit programmée" systemctl is-enabled cyberbrief-backup.timer
check "sauvegarde lancée par le serveur" systemctl start cyberbrief-backup.service
check "14 sauvegardes gardées, les plus récentes" \
  bash -c "[[ \"\$(ls deploy/backups/*.tar | wc -l)\" == 14 && -e '$archive' ]]"

# --- Visiteurs --------------------------------------------------------------------------

check "état : tout va bien" "$SERVER" status
compose stop site
python3 - <<'PYTHON' &
from http.server import BaseHTTPRequestHandler, HTTPServer

class Echo(BaseHTTPRequestHandler):
    def do_GET(self):
        body = (self.headers.get("X-Forwarded-For") or "").encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

HTTPServer(("127.0.0.1", 3000), Echo).serve_forever()
PYTHON
echo_server=$!
sleep 2
check "adresse de visiteur inventée : remplacée par la vraie" \
  bash -c "[[ \"\$(curl -sS -H 'X-Forwarded-For: 203.0.113.9' https://$DOMAIN/)\" == 127.0.0.1 ]]"
kill "$echo_server"
check "état : site arrêté signalé" refuses "$SERVER" status

finish
