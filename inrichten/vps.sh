#!/usr/bin/env bash
#
# Officium Neurona — neerzetten op een eigen server (VPS of VM met Linux)
# ═════════════════════════════════════════════════════════════════════════════
#
#   sudo bash vps.sh kaart.bedrijf.nl      ← met je eigen adres (aanbevolen)
#   sudo bash vps.sh                       ← zonder domein, om te proberen
#   sudo bash vps.sh --controleer          ← alleen kijken, niets veranderen
#
# In één regel, op de server zelf:
#
#   curl -fsSL https://raw.githubusercontent.com/innoworksai/officium-neurona/main/inrichten/vps.sh | sudo bash -s -- kaart.bedrijf.nl
#
# Nog een keer draaien is veilig: het werkt dan bij naar de nieuwste versie.
# De gegevens en de wachtwoorden blijven staan.
#
# Wat er komt te staan (alles op deze server, in /opt/officium-neurona):
#
#   web    Caddy: regelt HTTPS en vernieuwt het certificaat zelf
#   app    Officium Neurona
#   pand   de tekenaar van het huisje (gesloten programma, werkt met licentie)
#   db     Postgres, niet bereikbaar van buiten
#
set -euo pipefail

MAP="${NEURONA_MAP:-/opt/officium-neurona}"
APP_IMAGE="${NEURONA_APP_IMAGE:-ghcr.io/innoworksai/officium-neurona:latest}"
TEKENAAR_IMAGE="${NEURONA_TEKENAAR_IMAGE:-ghcr.io/innoworksai/officium-tekenaar:0.2}"
CONTROLEER=false
DOMEIN=""
for a in "$@"; do
  case "$a" in
    --controleer) CONTROLEER=true ;;
    -*) echo "Onbekende optie: $a"; exit 1 ;;
    *) DOMEIN="$a" ;;
  esac
done

blauw() { printf '\n\033[1m%s\033[0m\n' "$*"; }
ok()    { printf '   \033[32m✓\033[0m %s\n' "$*"; }
waar()  { printf '   \033[33m!\033[0m %s\n' "$*"; }
stop()  { printf '   \033[31m✕\033[0m %s\n' "$*"; exit 1; }
geheim() { head -c 48 /dev/urandom | base64 | tr -d '\n/+=' | cut -c1-"$1"; }
uit_env() { [[ -f "$MAP/.env" ]] && sed -n "s/^$1=//p" "$MAP/.env" | head -1 || true; }

blauw "Officium Neurona op deze server"

# ── 1 · past het hier? ──────────────────────────────────────────────────────
blauw "1 · Controle"
[[ "$(uname -s)" == "Linux" ]] || stop "Dit script werkt alleen op Linux."
[[ $EUID -eq 0 ]] || stop "Draai het als beheerder: zet 'sudo' ervoor."
case "$(uname -m)" in
  x86_64|amd64|aarch64|arm64) ok "processor $(uname -m)" ;;
  *) stop "Deze processor ($(uname -m)) wordt niet ondersteund." ;;
esac
command -v curl >/dev/null || stop "curl ontbreekt. Installeer het eerst, bijvoorbeeld: apt install curl"

MB=$(( $(sed -n 's/^MemTotal: *\([0-9]*\).*/\1/p' /proc/meminfo) / 1024 ))
if (( MB < 900 )); then waar "${MB} MB geheugen is krap, neem liever 1 GB of meer"; else ok "${MB} MB geheugen"; fi
VRIJ=$(( $(df -Pk /var | awk 'NR==2{print $4}') / 1024 ))
if (( VRIJ < 3000 )); then waar "${VRIJ} MB schijfruimte vrij, neem liever 3 GB of meer"; else ok "$(( VRIJ / 1024 )) GB schijfruimte vrij"; fi

DRAAIT=false
if command -v docker >/dev/null && [[ -f "$MAP/docker-compose.yml" ]] \
   && [[ -n "$(cd "$MAP" && docker compose ps -q web 2>/dev/null)" ]]; then DRAAIT=true; fi
if $DRAAIT; then
  ok "Officium Neurona staat hier al, dit wordt een update"
else
  for p in 80 443; do
    if (exec 3<>"/dev/tcp/127.0.0.1/$p") 2>/dev/null; then
      stop "Poort $p is al in gebruik door een ander programma. Neurona heeft 80 en 443 nodig."
    fi
  done
  ok "poort 80 en 443 zijn vrij"
fi

# ── 2 · het adres ───────────────────────────────────────────────────────────
blauw "2 · Adres"
[[ -n "$DOMEIN" ]] || DOMEIN="$(uit_env DOMEIN)"
DOMEIN="$(printf '%s' "$DOMEIN" | tr '[:upper:]' '[:lower:]' | sed -e 's#^https\{0,1\}://##' -e 's#/.*$##')"
IP="$(curl -4fsS --max-time 8 https://api.ipify.org 2>/dev/null || true)"
if [[ -z "$DOMEIN" ]]; then
  [[ -n "$IP" ]] || stop "Het adres van deze server is niet te vinden. Geef zelf een domein mee."
  DOMEIN="${IP//./-}.sslip.io"
  waar "geen domein opgegeven, ik gebruik ${DOMEIN}"
  waar "prima om te proberen; neem voor echt gebruik je eigen domein"
fi
[[ "$DOMEIN" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]] || stop "'${DOMEIN}' is geen geldig domein."
WIJST="$(getent ahostsv4 "$DOMEIN" 2>/dev/null | awk 'NR==1{print $1}' || true)"
if [[ -n "${NEURONA_TLS_INTERN:-}" ]]; then
  waar "test: eigen certificaat, niet voor echt gebruik"
elif [[ -z "$WIJST" ]]; then
  waar "${DOMEIN} wijst nog nergens heen. Maak bij je domein een A-record naar ${IP:-het IP van deze server}."
  $CONTROLEER || stop "Doe dat eerst en draai het script daarna opnieuw."
elif [[ -n "$IP" && "$WIJST" != "$IP" ]]; then
  waar "${DOMEIN} wijst naar ${WIJST}, maar deze server is ${IP}. HTTPS lukt dan waarschijnlijk niet."
else
  ok "${DOMEIN} wijst naar deze server"
fi

if $CONTROLEER; then blauw "Klaar met kijken. Er is niets veranderd."; exit 0; fi

# ── 3 · Docker ──────────────────────────────────────────────────────────────
blauw "3 · Docker"
if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  echo "     installeren, dit duurt een paar minuten"
  curl -fsSL https://get.docker.com -o /tmp/get-docker.sh
  sh /tmp/get-docker.sh >/tmp/neurona-docker.log 2>&1 || stop "Docker installeren lukte niet. Zie /tmp/neurona-docker.log"
  rm -f /tmp/get-docker.sh
fi
if ! docker info >/dev/null 2>&1; then
  systemctl enable --now docker >/dev/null 2>&1 || service docker start >/dev/null 2>&1 || true
  for _ in $(seq 1 20); do docker info >/dev/null 2>&1 && break; sleep 1; done
fi
docker info >/dev/null 2>&1 || stop "Docker start niet."
ok "$(docker --version | cut -d, -f1)"

# ── 4 · instellingen ────────────────────────────────────────────────────────
blauw "4 · Instellingen"
mkdir -p "$MAP"; chmod 700 "$MAP"
DB_WACHTWOORD="$(uit_env DB_WACHTWOORD)"; AUTH_SECRET="$(uit_env AUTH_SECRET)"; SETUPCODE="$(uit_env NEURONA_SETUPCODE)"
if [[ -n "$DB_WACHTWOORD" ]]; then ok "bestaande wachtwoorden blijven staan"; else ok "sterke wachtwoorden aangemaakt"; fi
[[ -n "$DB_WACHTWOORD" ]] || DB_WACHTWOORD="$(geheim 40)"
[[ -n "$AUTH_SECRET" ]]   || AUTH_SECRET="$(geheim 48)"
[[ -n "$SETUPCODE" ]]     || SETUPCODE="$(geheim 12)"
( umask 077; cat > "$MAP/.env" <<ENV
# Officium Neurona. Bewaar dit bestand goed: zonder DB_WACHTWOORD kom je niet bij de gegevens.
DOMEIN=${DOMEIN}
APP_IMAGE=${APP_IMAGE}
TEKENAAR_IMAGE=${TEKENAAR_IMAGE}
DB_WACHTWOORD=${DB_WACHTWOORD}
AUTH_SECRET=${AUTH_SECRET}
NEURONA_SETUPCODE=${SETUPCODE}
ENV
)
{ echo "${DOMEIN} {"; [[ -z "${NEURONA_TLS_INTERN:-}" ]] || echo "  tls internal"; printf '  encode zstd gzip\n  reverse_proxy app:3000\n}\n'; } > "$MAP/Caddyfile"
cat > "$MAP/docker-compose.yml" <<'COMPOSE'
# Gemaakt door vps.sh. Aanpassen kan in .env; dit bestand wordt bij een update overschreven.
name: officium-neurona
services:
  web:
    image: caddy:2-alpine
    restart: unless-stopped
    ports: ["80:80", "443:443", "443:443/udp"]
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - certificaten:/data
    depends_on: [app]

  app:
    image: ${APP_IMAGE}
    restart: unless-stopped
    environment:
      DATABASE_URL: postgres://neurona:${DB_WACHTWOORD}@db:5432/neurona
      AUTH_SECRET: ${AUTH_SECRET}
      APP_URL: https://${DOMEIN}
      NEURONA_SETUPCODE: ${NEURONA_SETUPCODE}
      PAND_URL: http://pand:4100
    depends_on:
      db: { condition: service_healthy }
      pand: { condition: service_started }

  pand:
    image: ${TEKENAAR_IMAGE}
    restart: unless-stopped

  db:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: neurona
      POSTGRES_PASSWORD: ${DB_WACHTWOORD}
      POSTGRES_DB: neurona
    volumes:
      - gegevens:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U neurona"]
      interval: 5s
      retries: 20

volumes:
  gegevens:
  certificaten:
COMPOSE
ok "alles staat in ${MAP}"

# ── 5 · starten ─────────────────────────────────────────────────────────────
blauw "5 · Starten"
cd "$MAP"
docker compose pull -q --ignore-pull-failures >/tmp/neurona-pull.log 2>&1 || true
docker compose up -d --remove-orphans >/tmp/neurona-start.log 2>&1 || { tail -5 /tmp/neurona-start.log; stop "Starten lukte niet. Zie /tmp/neurona-start.log"; }
docker compose exec -T web caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1 || true
docker image prune -f >/dev/null 2>&1 || true
ok "database, app, tekenaar en webserver gestart"

echo "     wachten op HTTPS, dit kan een minuut duren"
KLAAR=false
for _ in $(seq 1 60); do
  CODE="$(curl -s ${NEURONA_TLS_INTERN:+-k} --resolve "${DOMEIN}:443:127.0.0.1" -o /dev/null -w '%{http_code}' --max-time 5 "https://${DOMEIN}/login" || true)"
  [[ "$CODE" =~ ^(200|30[0-9])$ ]] && { KLAAR=true; break; }
  sleep 3
done
if $KLAAR; then ok "https://${DOMEIN} werkt"; else
  waar "https://${DOMEIN} antwoordt nog niet. Kijk met:  cd ${MAP} && docker compose logs --tail 50"
  exit 1
fi

# ── klaar ───────────────────────────────────────────────────────────────────
blauw "Klaar"
printf '     Adres       https://%s\n' "$DOMEIN"
printf '     Setup-code  %s\n\n' "$SETUPCODE"
echo "     Open het adres, vul de setup-code in en maak je account."
echo "     Bijwerken: draai dit script nog een keer."
echo "     Back-up:   cd ${MAP} && docker compose exec -T db pg_dump -U neurona neurona | gzip > neurona-\$(date +%F).sql.gz"
