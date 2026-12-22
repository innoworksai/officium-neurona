#!/usr/bin/env bash
#
# Officium Neurona — een installatie in Google Cloud neerzetten
# ═════════════════════════════════════════════════════════════════════════════
#
#   bash gcp.sh <bedrijf> [regio]
#   bash gcp.sh voorbeeld --controleer      ← alles nakijken, niets veranderen
#   bash gcp.sh voorbeeld --opruimen        ← alles weer weghalen
#
# Het makkelijkst in Google Cloud Shell (https://shell.cloud.google.com): daar is
# alles al geïnstalleerd en ben je al ingelogd.
#
# Gaat er iets mis, dan zegt het script wat er is, wat je moet doen en op welke
# pagina. Nog een keer draaien is altijd veilig: het gaat verder waar het bleef
# en maakt niets dubbel.
#
# Wat er komt te staan (alles in één eigen project, op naam van de klant):
#
#   1 · project       neurona-<bedrijf>
#   2 · facturering   gekoppeld aan het factuuraccount van de klant
#   3 · diensten      Cloud Run, Cloud SQL, Secret Manager
#   4 · database      Cloud SQL Postgres 16, kleinste machine, dagelijkse back-up
#   5 · geheimen      wachtwoorden in Secret Manager
#   6 · app           Cloud Run: de app met de tekenaar van het huisje ernaast
#   7 · proef         het script opent zelf het adres en kijkt of het werkt
#
# Zonder vragen (voor automatisch gebruik): NEURONA_JA=1, en zo nodig
# NEURONA_FACTUURACCOUNT, NEURONA_PROJECT, NEURONA_ORGANISATIE of NEURONA_MAP_ID.
#
set -euo pipefail

BEDRIJF=""; REGIO="europe-west4"; CONTROLEER=false; OPRUIMEN=false
for a in "$@"; do
  case "$a" in
    --controleer) CONTROLEER=true ;;
    --opruimen) OPRUIMEN=true ;;
    -*) echo "Onbekende optie: $a"; exit 1 ;;
    *) if [[ -z "$BEDRIJF" ]]; then BEDRIJF="$a"; else REGIO="$a"; fi ;;
  esac
done
if [[ -z "$BEDRIJF" ]]; then echo "Gebruik: bash gcp.sh <bedrijf> [regio] [--controleer | --opruimen]"; exit 1; fi

KORT=$(printf '%s' "$BEDRIJF" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9-' | cut -c1-17 | sed 's/^-*//; s/-*$//')
[[ -n "$KORT" ]] || { echo "Geef een bedrijfsnaam met letters of cijfers."; exit 1; }
SQL="neurona-db"; DB="neurona"; DB_GEBRUIKER="neurona"; SA="neurona-app"; DIENST="officium-neurona"
SQL_TIER="${NEURONA_SQL_TIER:-db-f1-micro}"
APP_IMAGE="${NEURONA_APP_IMAGE:-ghcr.io/innoworksai/officium-neurona:latest}"
TEKENAAR_IMAGE="${NEURONA_TEKENAAR_IMAGE:-ghcr.io/innoworksai/officium-tekenaar:0.2}"
PROJECT="${NEURONA_PROJECT:-}"
LOG="$(mktemp "${TMPDIR:-/tmp}/neurona-gcp.XXXXXX")"
PAUZE="${NEURONA_PAUZE:-5}"        # seconden tussen pogingen
CONSOLE="https://console.cloud.google.com"

# ── schermtekst ─────────────────────────────────────────────────────────────
blauw() { printf '\n\033[1m%s\033[0m\n' "$*"; }
ok()    { printf '   \033[32m✓\033[0m %s\n' "$*"; }
info()  { printf '     %s\n' "$*"; }
waar()  { printf '   \033[33m!\033[0m %s\n' "$*"; }
PROBLEMEN=0
# probleem "wat" "wat te doen" "link": stopt, of telt door bij --controleer
probleem() {
  printf '   \033[31m✕ %s\033[0m\n' "$1"
  [[ -z "${2:-}" ]] || info "Doen:  $2"
  [[ -z "${3:-}" ]] || info "Hier:  $3"
  PROBLEMEN=$((PROBLEMEN + 1))
  if ! $CONTROLEER; then info "Daarna: draai dit script gewoon opnieuw, het gaat verder waar het bleef."; exit 1; fi
}
kan_vragen() { [[ -z "${NEURONA_JA:-}" ]] && { : >/dev/tty; } 2>/dev/null; }
vraag() { local antwoord=""; printf '     %s ' "$1" >/dev/tty; read -r antwoord </dev/tty || true; printf '%s' "$antwoord"; }
geheim() { head -c 48 /dev/urandom | base64 | tr -d '\n/+=' | cut -c1-40; }

# ── uitleg bij fouten van Google ────────────────────────────────────────────
leg_uit() {
  local wat="$1" t; t="$(cat "$LOG")"
  if grep -qiE 'terms of service|must accept' <<<"$t"; then
    probleem "$wat: de voorwaarden van Google Cloud zijn nog niet geaccepteerd." "Open de console, log in met hetzelfde account en accepteer de voorwaarden." "$CONSOLE"
  elif grep -qiE 'reauth|invalid_grant|refresh.*token|gcloud auth login|not currently have an active account' <<<"$t"; then
    probleem "$wat: je inlog bij Google is verlopen." "Draai: gcloud auth login"
  elif grep -qiE 'billing quota' <<<"$t"; then
    probleem "$wat: er mogen niet meer projecten aan dit factuuraccount." "Koppel een oud project los, of vraag Google om meer ruimte." "https://support.google.com/code/contact/billing_quota_increase"
  elif grep -qiE 'billing (must be|account).*(enabled|not found|disabled|closed)|BILLING_DISABLED|PROJECT_BILLING_NOT|requires billing|billing (is )?(disabled|not (enabled|active))|billing.*delinquent' <<<"$t"; then
    probleem "$wat: de facturering van dit project staat niet aan." "Koppel een actief factuuraccount aan project ${PROJECT}." "$CONSOLE/billing/linkedaccount?project=${PROJECT}"
  elif grep -qiE 'project quota|exceeded your allotted' <<<"$t"; then
    probleem "$wat: je account mag niet meer projecten maken." "Verwijder een oud project, of vraag Google om meer." "https://support.google.com/code/contact/project_quota_increase"
  elif grep -qiE 'constraints/[a-zA-Z.]+|org(anization)? policy' <<<"$t"; then
    local regel; regel="$(grep -oE 'constraints/[a-zA-Z.]+' <<<"$t" | head -1 || true)"
    probleem "$wat: een regel van de organisatie houdt dit tegen${regel:+ (${regel})}." "Vraag de Google-beheerder om voor project ${PROJECT} een uitzondering te maken op die regel." "$CONSOLE/iam-admin/orgpolicies?project=${PROJECT}"
  elif grep -qiE 'RESOURCE_EXHAUSTED|quota' <<<"$t"; then
    probleem "$wat: een limiet van Google is bereikt." "Kijk welke limiet vol zit en vraag een verhoging aan." "$CONSOLE/iam-admin/quotas?project=${PROJECT}"
  elif grep -qiE 'manifest unknown|image.*(not found|does not exist|denied)|pull access|name unknown' <<<"$t"; then
    probleem "$wat: het programma van Neurona kon niet worden opgehaald." "Dit ligt aan ons. Neem contact op met Innoworks en stuur dit bestand mee: $LOG"
  elif grep -qiE 'failed to start|failed to listen|not ready and cannot serve|container.*exited' <<<"$t"; then
    probleem "$wat: de app start niet." "Bekijk de laatste regels van het logboek." "$CONSOLE/run/detail/${REGIO}/${DIENST}/logs?project=${PROJECT}"
  elif grep -qiE 'denied on secret' <<<"$t"; then
    probleem "$wat: de app mag nog niet bij de wachtwoorden." "Google heeft soms een paar minuten nodig. Wacht even."
  elif grep -qiE 'PERMISSION_DENIED|does not have (the )?(required )?permission|not have permission|forbidden|\b403\b' <<<"$t"; then
    probleem "$wat: je account ($WIE) heeft hier geen rechten voor." "Vraag de beheerder om de rol Eigenaar (Owner)${PROJECT:+ op project ${PROJECT}}." "$CONSOLE/iam-admin/iam${PROJECT:+?project=${PROJECT}}"
  elif grep -qiE 'could not resolve|connection (timed|reset|refused|aborted)|network is unreachable|SSLError|temporar(y|ily)|unavailable' <<<"$t"; then
    probleem "$wat: Google was even niet bereikbaar." "Controleer je internet en probeer het zo nog eens. Storing? Zie de link." "https://status.cloud.google.com"
  else
    probleem "$wat lukte niet." "Dit kent het script niet. De melding van Google staat hierboven, het hele verslag in $LOG. Stuur dat naar Innoworks."
  fi
}
melding() { sed 's/^/       | /' "$LOG" | grep -v '^       | *$' | tail -6; }
# doe "wat" commando…: voert uit, en legt het uit als het misgaat
doe() {
  local wat="$1"; shift
  if "$@" >"$LOG" 2>&1; then return 0; fi
  melding; leg_uit "$wat"
}
# volhoud "wat" keren commando…: voor dingen die bij Google even moeten doorwerken
volhoud() {
  local wat="$1" keren="$2" i; shift 2
  for ((i = 1; i <= keren; i++)); do
    if "$@" >"$LOG" 2>&1; then return 0; fi
    # Alleen opnieuw proberen als wachten kan helpen.
    grep -qiE 'does not exist|not been used|is disabled|propagat|try again|concurrent|conflict|unavailable|not found|has not been|in progress|denied on secret|409|503' "$LOG" || break
    ((i == keren)) || sleep "$PAUZE"
  done
  melding; leg_uit "$wat"
}
stil() { "$@" >/dev/null 2>&1; }

# ── 0 · voorwaarden ─────────────────────────────────────────────────────────
WIE="onbekend"
blauw "Officium Neurona · ${BEDRIJF} · Google Cloud · ${REGIO}"
$CONTROLEER && info "Alleen nakijken, er verandert niets."
blauw "0 · Je computer en je inlog"
if ! command -v gcloud >/dev/null; then
  CONTROLEER=false
  probleem "Het programma gcloud ontbreekt." "Gebruik Google Cloud Shell, daar zit het al in. Of installeer het: https://cloud.google.com/sdk/docs/install" "https://shell.cloud.google.com"
fi
WIE="$(gcloud config get-value account 2>/dev/null || true)"
if [[ -z "$WIE" || "$WIE" == "(unset)" ]] || ! gcloud auth print-access-token >/dev/null 2>"$LOG"; then
  CONTROLEER=false
  probleem "Je bent niet (meer) ingelogd bij Google." "Draai: gcloud auth login"
fi
ok "ingelogd als ${WIE}"
if grep -q 'invoker-iam-check' <<<"$(gcloud run deploy --help 2>/dev/null)"; then ok "gcloud is nieuw genoeg"; else
  probleem "Je gcloud is te oud." "Draai: gcloud components update"
fi

# ── 1 · project ─────────────────────────────────────────────────────────────
blauw "1 · Project"
# Een eerder begonnen installatie vinden we terug aan het label.
[[ -n "$PROJECT" ]] || PROJECT="$(gcloud projects list --filter="labels.officium-neurona=${KORT} AND lifecycleState=ACTIVE" --format='value(projectId)' --limit=1 2>/dev/null || true)"
NIEUW=false
if [[ -z "$PROJECT" ]]; then PROJECT="neurona-${KORT}"; fi
STAAT="$(gcloud projects describe "$PROJECT" --format='value(lifecycleState)' 2>/dev/null || true)"
if [[ "$STAAT" == "DELETE_REQUESTED" ]]; then
  waar "project ${PROJECT} staat in de prullenbak, ik neem een nieuwe naam"
  STAAT=""; PROJECT="neurona-${KORT}-$(geheim | tr -cd '0-9a-z' | cut -c1-4)"
fi
[[ -n "$STAAT" ]] || NIEUW=true

if $OPRUIMEN; then
  blauw "Opruimen"
  if $NIEUW; then ok "Er staat niets: project ${PROJECT} bestaat niet."; exit 0; fi
  waar "Dit haalt het hele project ${PROJECT} weg: de app, de database en alle gegevens."
  if [[ -n "${NEURONA_BEVESTIG:-}" ]]; then BEVESTIG="$NEURONA_BEVESTIG"; elif kan_vragen; then BEVESTIG="$(vraag "Typ de naam van het project om door te gaan:")"; else BEVESTIG=""; fi
  if [[ "$BEVESTIG" != "$PROJECT" ]]; then echo "     Niet bevestigd, er is niets verwijderd."; exit 1; fi
  doe "Project verwijderen" gcloud projects delete "$PROJECT" -q
  ok "project ${PROJECT} is verwijderd. Tot 30 dagen terug te halen:"
  info "$CONSOLE/cloud-resource-manager?pendingDeletion=true"
  exit 0
fi

# ── 2a · facturering: kijken vóór we iets aanmaken ──────────────────────────
kies_factuuraccount() {
  FACTUUR="${NEURONA_FACTUURACCOUNT:-}"
  [[ -z "$FACTUUR" ]] || return 0
  local alle open aantal keuze
  while :; do
    if ! alle="$(gcloud billing accounts list --format='csv[no-heading](name.basename(),open,displayName)' 2>"$LOG")"; then melding; leg_uit "Factuuraccounts opvragen"; return 1; fi
    open="$(grep -i ',true,' <<<"$alle" || true)"
    aantal="$(grep -c . <<<"$open" || true)"
    [[ "$aantal" == 0 ]] || break
    if [[ -n "$alle" ]]; then
      printf '   \033[31m✕ %s\033[0m\n' "Je factuuraccount staat uit. Meestal is de betaalkaart verlopen of de proefperiode voorbij."
      info "Doen:  zet het weer aan of vernieuw de betaalmethode."
      info "Hier:  $CONSOLE/billing/$(head -1 <<<"$alle" | cut -d, -f1)"
    else
      printf '   \033[31m✕ %s\033[0m\n' "Er is nog geen facturering ingesteld bij Google."
      info "Doen:  maak een factuuraccount aan en vul een betaalmethode in."
      info "       Je hebt een creditcard of bankrekening nodig. Google rekent niet meteen iets af."
      info "Hier:  $CONSOLE/billing"
    fi
    PROBLEMEN=$((PROBLEMEN + 1))
    $CONTROLEER && return 1
    if ! kan_vragen; then info "Daarna: draai dit script gewoon opnieuw."; exit 1; fi
    vraag "Klaar? Druk op Enter, dan kijk ik opnieuw (Ctrl-C om te stoppen)." >/dev/null; echo
  done
  if [[ "$aantal" == 1 ]]; then FACTUUR="$(cut -d, -f1 <<<"$open")"; ok "factuuraccount: $(cut -d, -f3- <<<"$open") (${FACTUUR})"; return 0; fi
  waar "je hebt ${aantal} factuuraccounts, kies bewust: daar komen de kosten op"
  nl -w5 -s'  ' <<<"$(awk -F, '{print $3" ("$1")"}' <<<"$open")"
  if $CONTROLEER; then return 0; fi
  if ! kan_vragen; then probleem "Ik kies niet zelf wie er betaalt." "Geef het nummer mee: NEURONA_FACTUURACCOUNT=<nummer> bash gcp.sh ${BEDRIJF}"; fi
  keuze="$(vraag "Welk nummer?")"
  [[ "$keuze" =~ ^[0-9]+$ ]] && (( keuze >= 1 && keuze <= aantal )) || probleem "'${keuze}' staat niet in de lijst."
  FACTUUR="$(sed -n "${keuze}p" <<<"$open" | cut -d, -f1)"
}
GEKOPPELD=false
if ! $NIEUW && [[ "$(gcloud billing projects describe "$PROJECT" --format='value(billingEnabled)' 2>/dev/null || true)" == "True" ]]; then GEKOPPELD=true; fi
FACTUUR=""
if $NIEUW; then info "project ${PROJECT} bestaat nog niet"; else ok "project ${PROJECT} bestaat"; fi
$GEKOPPELD || kies_factuuraccount || true

if $CONTROLEER; then
  $GEKOPPELD && ok "facturering staat aan"
  if ! $NIEUW; then
    blauw "Wat er staat"
    AAN="$(gcloud services list --enabled --project="$PROJECT" --format='value(config.name)' 2>/dev/null || true)"
    for a in run sqladmin secretmanager iam; do if grep -q "^$a.googleapis.com$" <<<"$AAN"; then ok "dienst $a"; else waar "dienst $a staat uit"; fi; done
    S="$(gcloud sql instances describe "$SQL" --project="$PROJECT" --format='value(state)' 2>/dev/null || true)"; [[ "$S" == RUNNABLE ]] && ok "database draait" || waar "database: ${S:-staat er niet}"
    A="$(gcloud run services describe "$DIENST" --project="$PROJECT" --region="$REGIO" --format='value(status.url)' 2>/dev/null || true)"; [[ -n "$A" ]] && ok "app: $A" || waar "app staat er niet"
  fi
  if (( PROBLEMEN > 0 )); then blauw "${PROBLEMEN} ding(en) om eerst op te lossen."; exit 1; fi
  blauw "Alles klaar om te beginnen. Er is niets veranderd."; exit 0
fi

if $NIEUW; then
  waar "Dit kost het bedrijf naar schatting 10 tot 15 euro per maand, vooral voor de database."
  if kan_vragen; then
    J="$(vraag "Neerzetten in project ${PROJECT}? (j/n)")"
    [[ "$J" =~ ^[jJyY] ]] || { echo "     Gestopt, er is niets aangemaakt."; exit 1; }
  fi
  OUDER=()
  [[ -z "${NEURONA_ORGANISATIE:-}" ]] || OUDER=(--organization="$NEURONA_ORGANISATIE")
  [[ -z "${NEURONA_MAP_ID:-}" ]] || OUDER=(--folder="$NEURONA_MAP_ID")
  maak_project() { gcloud projects create "$PROJECT" --name="Neurona ${KORT}" --labels="officium-neurona=${KORT}" ${OUDER[@]+"${OUDER[@]}"} -q; }
  if ! maak_project >"$LOG" 2>&1; then
    if grep -qiE 'already in use|already exists' "$LOG" && [[ -z "${NEURONA_PROJECT:-}" ]]; then
      PROJECT="neurona-${KORT}-$(geheim | tr -cd '0-9a-z' | cut -c1-4)"
      info "die naam is al bezet bij Google, het wordt ${PROJECT}"
      doe "Project aanmaken" maak_project
    else melding; leg_uit "Project aanmaken"; fi
  fi
  ok "project ${PROJECT} aangemaakt"
fi
# Alleen voor dit script: je eigen gcloud-instellingen blijven zoals ze waren.
export CLOUDSDK_CORE_PROJECT="$PROJECT"
NUMMER="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')"

# ── 2b · facturering koppelen ───────────────────────────────────────────────
blauw "2 · Facturering"
if ! $GEKOPPELD; then
  volhoud "Factuuraccount koppelen" 4 gcloud billing projects link "$PROJECT" --billing-account="$FACTUUR" -q
  for _ in 1 2 3 4 5 6; do
    [[ "$(gcloud billing projects describe "$PROJECT" --format='value(billingEnabled)' 2>/dev/null || true)" == "True" ]] && { GEKOPPELD=true; break; }
    sleep "$PAUZE"
  done
  $GEKOPPELD || probleem "Het factuuraccount is gekoppeld, maar staat niet aan." "Controleer of het factuuraccount actief is en een geldige betaalmethode heeft." "$CONSOLE/billing/linkedaccount?project=${PROJECT}"
fi
ok "facturering staat aan"

# ── 3 · diensten ────────────────────────────────────────────────────────────
blauw "3 · Diensten van Google aanzetten"
volhoud "Diensten aanzetten" 6 gcloud services enable run.googleapis.com sqladmin.googleapis.com secretmanager.googleapis.com iam.googleapis.com -q
ok "Cloud Run, Cloud SQL, Secret Manager"

# ── 4 · database ────────────────────────────────────────────────────────────
blauw "4 · Database"
sql_staat() { gcloud sql instances describe "$SQL" --format='value(state)' 2>/dev/null || true; }
S="$(sql_staat)"
if [[ -z "$S" ]]; then
  info "aanmaken, dit duurt 5 tot 15 minuten. Je kunt dit venster gewoon open laten staan."
  # Publiek adres zonder toegestane netwerken: alleen bereikbaar via de Cloud SQL-
  # connector met rechten (zoals Cloud Run doet), niet vanaf internet.
  maak_db() {
    gcloud sql instances create "$SQL" --database-version=POSTGRES_16 --edition=enterprise --tier="$SQL_TIER" \
      --region="$REGIO" --storage-size=10 --storage-auto-increase --backup-start-time=03:00 -q
  }
  for poging in 1 2 3; do
    if maak_db >"$LOG" 2>&1; then break; fi
    [[ -z "$(sql_staat)" ]] || break                     # loopt nog, daar wachten we hieronder op
    if (( poging < 3 )) && grep -qiE 'not been used|is disabled|propagat|unavailable|try again' "$LOG"; then sleep "$PAUZE"; continue; fi
    melding; leg_uit "Database aanmaken"
  done
fi
for ((i = 0; i < ${NEURONA_DB_WACHT:-120}; i++)); do
  S="$(sql_staat)"
  case "$S" in
    RUNNABLE) break ;;
    FAILED) probleem "Google kon de database niet aanmaken." "Verwijder database ${SQL} op deze pagina." "$CONSOLE/sql/instances?project=${PROJECT}" ;;
    SUSPENDED) probleem "Google heeft de database stilgezet, meestal door de facturering." "Kijk of het factuuraccount nog actief is." "$CONSOLE/billing/linkedaccount?project=${PROJECT}" ;;
  esac
  (( i % 6 )) || info "database is nog niet klaar (${S:-start op}), ik wacht"
  sleep "$PAUZE"
done
[[ "$S" == RUNNABLE ]] || probleem "De database is na lang wachten nog niet klaar." "Kijk of hij op deze pagina op groen staat." "$CONSOLE/sql/instances?project=${PROJECT}"
stil gcloud sql databases describe "$DB" --instance="$SQL" || volhoud "Database inrichten" 3 gcloud sql databases create "$DB" --instance="$SQL" -q
VERBINDING="$(gcloud sql instances describe "$SQL" --format='value(connectionName)')"
ok "database draait, met elke nacht een back-up"

# ── 5 · geheimen ────────────────────────────────────────────────────────────
#
# Alles staat alleen in Secret Manager. Wie het script opnieuw draait, krijgt
# dezelfde geheimen: niemand wordt uitgelogd.
blauw "5 · Wachtwoorden"
lees_geheim() { gcloud secrets versions access latest --secret="$1" 2>/dev/null || true; }
schrijf_geheim() {
  stil gcloud secrets describe "$1" || volhoud "Kluis aanmaken ($1)" 5 gcloud secrets create "$1" --replication-policy=user-managed --locations="$REGIO" -q
  printf '%s' "$2" >"$LOG.geheim"; chmod 600 "$LOG.geheim"
  volhoud "Wachtwoord opslaan ($1)" 3 gcloud secrets versions add "$1" --data-file="$LOG.geheim" -q
  rm -f "$LOG.geheim"
}
trap 'rm -f "$LOG.geheim"' EXIT
for g in neurona-db-wachtwoord neurona-auth-secret neurona-setupcode; do
  [[ -n "$(lees_geheim $g)" ]] || { w="$(geheim)"; [[ $g != neurona-setupcode ]] || w="${w:0:12}"; schrijf_geheim "$g" "$w"; }
done
WW="$(lees_geheim neurona-db-wachtwoord)"
[[ -n "$WW" ]] || probleem "Het databasewachtwoord is niet te lezen." "Geef je account de rol Secret Manager Secret Accessor." "$CONSOLE/iam-admin/iam?project=${PROJECT}"
if grep -qx "$DB_GEBRUIKER" <<<"$(gcloud sql users list --instance="$SQL" --format='value(name)' 2>/dev/null)"; then
  volhoud "Databasegebruiker" 3 gcloud sql users set-password "$DB_GEBRUIKER" --instance="$SQL" --password="$WW" -q
else
  volhoud "Databasegebruiker" 3 gcloud sql users create "$DB_GEBRUIKER" --instance="$SQL" --password="$WW" -q
fi
URL="postgres://${DB_GEBRUIKER}:${WW}@localhost/${DB}"
[[ "$(lees_geheim neurona-database-url)" == "$URL" ]] || schrijf_geheim neurona-database-url "$URL"
unset WW URL w
ok "sterke wachtwoorden staan in Secret Manager"

SA_MAIL="${SA}@${PROJECT}.iam.gserviceaccount.com"
stil gcloud iam service-accounts describe "$SA_MAIL" || volhoud "Account voor de app" 4 gcloud iam service-accounts create "$SA" --display-name="Officium Neurona app" -q
for rol in roles/cloudsql.client roles/secretmanager.secretAccessor; do
  volhoud "Rechten voor de app" 8 gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:${SA_MAIL}" --role="$rol" --condition=None -q
done
ok "de app mag alleen bij de database en deze wachtwoorden"

# ── 6 · app ─────────────────────────────────────────────────────────────────
#
# De app en de tekenaar draaien samen in één dienst. De app praat met de
# tekenaar via localhost; van buiten is hij niet bereikbaar. Bij de eerste start
# maakt de app zelf de tabellen aan.
blauw "6 · App"
ADRES="https://${DIENST}-${NUMMER}.${REGIO}.run.app"
EIGEN="$(gcloud run services describe "$DIENST" --region="$REGIO" --format=json 2>/dev/null | grep -A1 '"name": "APP_URL"' | grep -oE 'https://[^"]+' | head -1 || true)"
[[ -z "$EIGEN" || "$EIGEN" == *.run.app ]] || { ADRES="$EIGEN"; info "eigen domein blijft staan: ${ADRES}"; }
[[ -z "${NEURONA_APP_URL:-}" ]] || ADRES="${NEURONA_APP_URL%/}"
zet_app() {   # $1: hoe de site openbaar wordt
  gcloud run deploy "$DIENST" --region="$REGIO" -q --service-account="$SA_MAIL" --add-cloudsql-instances="$VERBINDING" \
    "$1" --min-instances=0 --max-instances=3 \
    --container=app --image="$APP_IMAGE" --port=3000 --memory=512Mi --cpu=1 \
      --set-secrets="DATABASE_URL=neurona-database-url:latest,AUTH_SECRET=neurona-auth-secret:latest,NEURONA_SETUPCODE=neurona-setupcode:latest" \
      --set-env-vars="DATABASE_SOCKET=/cloudsql/${VERBINDING},PAND_URL=http://localhost:4100,APP_URL=${ADRES}" --depends-on=pand \
    --container=pand --image="$TEKENAAR_IMAGE" --memory=256Mi --cpu=1 --set-env-vars="PORT=4100" \
      --startup-probe="httpGet.path=/gezond,httpGet.port=4100,periodSeconds=2,timeoutSeconds=2,failureThreshold=30"
}
# Nieuwe Google-organisaties verbieden 'allUsers'. Daarom eerst zonder die regel;
# alleen als de organisatie juist dát verbiedt, proberen we de oude manier.
if ! zet_app --no-invoker-iam-check >"$LOG" 2>&1; then
  if grep -qi 'requireInvokerIam' "$LOG"; then doe "App starten" zet_app --allow-unauthenticated
  elif grep -qiE 'denied on secret|does not exist|propagat|unavailable' "$LOG"; then sleep "$PAUZE"; volhoud "App starten" 12 zet_app --no-invoker-iam-check
  else melding; leg_uit "App starten"; fi
fi
ok "app en tekenaar staan er"

# ── 7 · proef ───────────────────────────────────────────────────────────────
blauw "7 · Werkt het echt?"
CODE=""
for ((i = 0; i < 24; i++)); do
  CODE="$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "${ADRES}/setup" || true)"
  [[ "$CODE" =~ ^(200|30[0-9])$ ]] && break
  sleep "$PAUZE"
done
case "$CODE" in
  200|30[0-9]) ok "${ADRES} antwoordt, en de database doet mee" ;;
  403) probleem "De app draait, maar Google laat bezoekers niet toe." "Vraag de Google-beheerder om openbare toegang toe te staan voor Cloud Run-dienst ${DIENST}." "$CONSOLE/run/detail/${REGIO}/${DIENST}/security?project=${PROJECT}" ;;
  000|"") probleem "${ADRES} is niet bereikbaar." "Wacht een paar minuten en draai het script opnieuw. Bij een eigen domein: controleer de DNS." ;;
  *) probleem "De app geeft een foutmelding (${CODE})." "Bekijk het logboek, de reden staat meestal in de laatste regels." "$CONSOLE/run/detail/${REGIO}/${DIENST}/logs?project=${PROJECT}" ;;
esac
rm -f "$LOG"

blauw "Klaar"
info "Adres:       ${ADRES}"
info "Setup-code:  $(lees_geheim neurona-setupcode)   (alleen nodig bij het inrichten)"
info "Voor de AI:  ${ADRES}/api/mcp"
info ""
info "Open het adres, vul de setup-code in en maak je account."
info "Bijwerken: draai dit script opnieuw.   Weghalen: bash gcp.sh ${BEDRIJF} --opruimen"
