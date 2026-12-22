#!/usr/bin/env bash
#
# Officium Neurona — een installatie in Microsoft Azure neerzetten
# ═════════════════════════════════════════════════════════════════════════════
#
#   bash azure.sh <bedrijf> [regio]
#   bash azure.sh voorbeeld --controleer     ← alles nakijken, niets veranderen
#   bash azure.sh voorbeeld --opruimen       ← alles weer weghalen
#
# Het makkelijkst in Azure Cloud Shell (https://shell.azure.com, kies Bash): daar
# is alles al geïnstalleerd en ben je al ingelogd.
#
# Gaat er iets mis, dan zegt het script wat er is, wat je moet doen en op welke
# pagina. Nog een keer draaien is altijd veilig: het gaat verder waar het bleef
# en maakt niets dubbel.
#
#   1 · abonnement       het Azure-abonnement van de klant (subscription)
#   2 · resource group   rg-neurona-<bedrijf>
#   3 · diensten         Container Apps en Postgres
#   4 · database         PostgreSQL Flexible Server, kleinste machine, back-ups
#   5 · app              Container Apps: de app met de tekenaar ernaast
#   6 · proef            het script opent zelf het adres en kijkt of het werkt
#
# Zonder vragen (voor automatisch gebruik): NEURONA_JA=1, en zo nodig
# NEURONA_ABONNEMENT=<id of naam>.
#
set -euo pipefail

BEDRIJF=""; REGIO=""; CONTROLEER=false; OPRUIMEN=false
for a in "$@"; do
  case "$a" in
    --controleer) CONTROLEER=true ;;
    --opruimen) OPRUIMEN=true ;;
    -*) echo "Onbekende optie: $a"; exit 1 ;;
    *) if [[ -z "$BEDRIJF" ]]; then BEDRIJF="$a"; else REGIO="$a"; fi ;;
  esac
done
if [[ -z "$BEDRIJF" ]]; then echo "Gebruik: bash azure.sh <bedrijf> [regio] [--controleer | --opruimen]"; exit 1; fi

KORT=$(printf '%s' "$BEDRIJF" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9' | cut -c1-16)
[[ -n "$KORT" ]] || { echo "Geef een bedrijfsnaam met letters of cijfers."; exit 1; }
RG="rg-neurona-${KORT}"; OMGEVING="neurona-omgeving"; APP="officium-neurona"; DB="neurona"; DB_GEBRUIKER="neurona"
# Nieuwe abonnementen mogen niet overal een database maken. Lukt de eerste regio
# niet, dan probeert het script de volgende. Allemaal binnen de EU.
REGIOS="${REGIO:-westeurope northeurope swedencentral germanywestcentral francecentral}"
APP_IMAGE="${NEURONA_APP_IMAGE:-ghcr.io/innoworksai/officium-neurona:latest}"
TEKENAAR_IMAGE="${NEURONA_TEKENAAR_IMAGE:-ghcr.io/innoworksai/officium-tekenaar:0.2}"
LOG="$(mktemp "${TMPDIR:-/tmp}/neurona-azure.XXXXXX")"
PAUZE="${NEURONA_PAUZE:-5}"
PORTAL="https://portal.azure.com"
ABONNEMENTEN="$PORTAL/#blade/Microsoft_Azure_Billing/SubscriptionsBlade"
SUB=""; SUBNAAM=""

# ── schermtekst ─────────────────────────────────────────────────────────────
blauw() { printf '\n\033[1m%s\033[0m\n' "$*"; }
ok()    { printf '   \033[32m✓\033[0m %s\n' "$*"; }
info()  { printf '     %s\n' "$*"; }
waar()  { printf '   \033[33m!\033[0m %s\n' "$*"; }
PROBLEMEN=0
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
# Altijd in het gekozen abonnement, zonder je eigen az-instelling te veranderen.
azs() { az "$@" --subscription "$SUB" --only-show-errors; }
rgpagina() { printf '%s' "$PORTAL/#resource/subscriptions/${SUB}/resourceGroups/${RG}/overview"; }

# ── uitleg bij fouten van Azure ─────────────────────────────────────────────
leg_uit() {
  local wat="$1" t; t="$(cat "$LOG")"
  if grep -qiE 'az login|AADSTS|token.*expired|refresh token|InvalidAuthenticationToken' <<<"$t"; then
    probleem "$wat: je inlog bij Microsoft is verlopen, of je hebt extra bevestiging nodig." "Draai: az login"
  elif grep -qiE 'ReadOnlyDisabledSubscription|SubscriptionNotRegistered.*disabled|subscription.*(is disabled|disabled and)|spending limit' <<<"$t"; then
    probleem "$wat: het abonnement staat stil. Meestal is het tegoed op of klopt de betaalmethode niet." "Zet het abonnement weer aan of zet het om naar betalen naar gebruik." "$ABONNEMENTEN"
  elif grep -qiE 'RequestDisallowedByPolicy|disallowed by policy' <<<"$t"; then
    probleem "$wat: een regel van de organisatie houdt dit tegen." "Vraag de Azure-beheerder om een uitzondering voor resource group ${RG}." "$PORTAL/#blade/Microsoft_Azure_Policy/PolicyMenuBlade/Compliance"
  elif grep -qiE 'AuthorizationFailed|does not have authorization|Forbidden' <<<"$t"; then
    probleem "$wat: je account heeft hier geen rechten voor." "Vraag de beheerder om de rol Inzender (Contributor) of Eigenaar op abonnement '${SUBNAAM}'." "$ABONNEMENTEN"
  elif regio_dicht; then
    probleem "$wat: Microsoft laat dit abonnement in geen van deze regio's een database maken: ${REGIOS}." "Geef een andere regio mee, of vraag toegang aan (issue type: Service and subscription limits)." "$PORTAL/#blade/Microsoft_Azure_Support/HelpAndSupportBlade/newsupportrequest"
  elif grep -qiE 'MaxNumberOf.*Environment|ManagedEnvironment.*(quota|limit)|environment count' <<<"$t"; then
    probleem "$wat: dit abonnement mag geen extra app-omgeving maken in deze regio." "Verwijder een oude omgeving, of vraag meer ruimte aan bij Quotas." "$PORTAL/#view/Microsoft_Azure_Capacity/QuotaMenuBlade/~/myQuotas"
  elif grep -qiE 'quota|exceed' <<<"$t"; then
    probleem "$wat: een limiet van Azure is bereikt." "Kijk welke limiet vol zit en vraag een verhoging aan." "$PORTAL/#view/Microsoft_Azure_Capacity/QuotaMenuBlade/~/myQuotas"
  elif grep -qiE 'MANIFEST_UNKNOWN|InvalidParameterValueInContainerTemplate|unable to pull|UNAUTHORIZED: authentication|DENIED' <<<"$t"; then
    probleem "$wat: het programma van Neurona kon niet worden opgehaald." "Dit ligt aan ons. Neem contact op met Innoworks en stuur dit bestand mee: $LOG"
  elif grep -qiE 'could not resolve|connection (timed|reset|refused|aborted)|Max retries|temporar(y|ily)|ServiceUnavailable|GatewayTimeout' <<<"$t"; then
    probleem "$wat: Azure was even niet bereikbaar." "Controleer je internet en probeer het zo nog eens. Storing? Zie de link." "https://azure.status.microsoft"
  else
    probleem "$wat lukte niet." "Dit kent het script niet. De melding van Azure staat hierboven, het hele verslag in $LOG. Stuur dat naar Innoworks."
  fi
}
regio_dicht() { grep -qiE 'does not have access to create|restricted (in|from)|is not accepting creation|not allowed to provision|LocationIsOfferRestricted|SKU is not supported in this region|LocationNotAvailableForResourceType|capacity constraint|NoRegisteredProviderFound.*location' "$LOG"; }
melding() { sed 's/^/       | /' "$LOG" | grep -v '^       | *$' | tail -6; }
doe() { local wat="$1"; shift; if "$@" >"$LOG" 2>&1; then return 0; fi; melding; leg_uit "$wat"; }
volhoud() {
  local wat="$1" keren="$2" i; shift 2
  for ((i = 1; i <= keren; i++)); do
    if "$@" >"$LOG" 2>&1; then return 0; fi
    grep -qiE 'MissingSubscriptionRegistration|not registered|try again|conflict|InProgress|busy|ServiceUnavailable|TooManyRequests|not found|429|409|503' "$LOG" || break
    ((i == keren)) || sleep "$PAUZE"
  done
  melding; leg_uit "$wat"
}
stil() { "$@" >/dev/null 2>&1; }

# ── 0 · voorwaarden ─────────────────────────────────────────────────────────
blauw "Officium Neurona · ${BEDRIJF} · Microsoft Azure"
$CONTROLEER && info "Alleen nakijken, er verandert niets."
blauw "0 · Je computer en je inlog"
if ! command -v az >/dev/null; then
  CONTROLEER=false
  probleem "Het programma az ontbreekt." "Gebruik Azure Cloud Shell (kies Bash), daar zit het al in. Of installeer het: https://learn.microsoft.com/cli/azure/install-azure-cli" "https://shell.azure.com"
fi
if ! az account list --query '[].id' -o tsv >"$LOG" 2>&1 || grep -qi 'az login' "$LOG"; then
  CONTROLEER=false; probleem "Je bent niet (meer) ingelogd bij Microsoft." "Draai: az login"
fi
az extension add --name containerapp --upgrade -y --only-show-errors >/dev/null 2>&1 || stil az extension show --name containerapp || {
  CONTROLEER=false; probleem "Het onderdeel 'containerapp' van az ontbreekt en installeren lukte niet." "Draai: az upgrade, en daarna: az extension add --name containerapp"; }
ok "ingelogd, en az is compleet"

# ── 1 · abonnement en facturering ───────────────────────────────────────────
blauw "1 · Abonnement en facturering"
lijst="$(az account list --all --query '[].[id,state,name]' -o tsv 2>/dev/null || true)"
GEZOCHT="${NEURONA_ABONNEMENT:-}"
if [[ -z "$lijst" ]]; then
  CONTROLEER=false
  probleem "Er is nog geen Azure-abonnement, dus ook geen facturering." "Maak een abonnement aan en vul een betaalmethode in. Log daarna opnieuw in met: az login" "$ABONNEMENTEN"
fi
if [[ -n "$GEZOCHT" ]]; then
  regel="$(awk -F'\t' -v z="$GEZOCHT" '$1==z || $3==z' <<<"$lijst" | head -1)"
  [[ -n "$regel" ]] || { CONTROLEER=false; probleem "Abonnement '${GEZOCHT}' staat niet bij dit account." "Kies er een uit deze lijst: $(cut -f3 <<<"$lijst" | tr '\n' ',' | sed 's/,$//; s/,/, /g')"; }
else
  actief="$(awk -F'\t' '$2=="Enabled" || $2=="PastDue"' <<<"$lijst")"
  aantal="$(grep -c . <<<"$actief" || true)"
  if [[ "$aantal" == 0 ]]; then regel="$(head -1 <<<"$lijst")"
  elif [[ "$aantal" == 1 ]]; then regel="$actief"
  else
    waar "je hebt ${aantal} abonnementen, kies bewust: daar komen de kosten op"
    nl -w5 -s'  ' <<<"$(cut -f3 <<<"$actief")"
    if kan_vragen; then
      keuze="$(vraag "Welk nummer?")"
      if ! { [[ "$keuze" =~ ^[0-9]+$ ]] && (( keuze >= 1 && keuze <= aantal )); }; then CONTROLEER=false; probleem "'${keuze}' staat niet in de lijst."; fi
      regel="$(sed -n "${keuze}p" <<<"$actief")"
    else
      CONTROLEER=false; probleem "Ik kies niet zelf wie er betaalt." "Geef het abonnement mee: NEURONA_ABONNEMENT=<naam> bash azure.sh ${BEDRIJF}"
    fi
  fi
fi
SUB="$(cut -f1 <<<"$regel")"; SUBSTAAT="$(cut -f2 <<<"$regel")"; SUBNAAM="$(cut -f3 <<<"$regel")"
case "$SUBSTAAT" in
  Enabled) ok "abonnement '${SUBNAAM}' is actief" ;;
  PastDue) waar "abonnement '${SUBNAAM}' heeft een openstaande rekening. Betaal die op tijd, anders stopt de app."; info "$ABONNEMENTEN" ;;
  Warned|Disabled|Expired) probleem "Abonnement '${SUBNAAM}' staat stil (${SUBSTAAT}). Meestal is het tegoed op, of klopt de betaalmethode niet." "Open het abonnement en kies 'Opnieuw activeren' of 'Upgraden'. Vernieuw zo nodig de betaalmethode." "$ABONNEMENTEN" ;;
  *) probleem "Abonnement '${SUBNAAM}' is niet bruikbaar (${SUBSTAAT:-onbekend})." "Kies of maak een ander abonnement." "$ABONNEMENTEN" ;;
esac
SOORT="$(az rest --method get --url "https://management.azure.com/subscriptions/${SUB}?api-version=2022-12-01" --query 'subscriptionPolicies.quotaId' -o tsv 2>/dev/null || true)"
if [[ "$SOORT" == FreeTrial* ]]; then
  waar "dit is een gratis proefabonnement: prima om te testen, maar het stopt als het tegoed op is"
fi

BESTAAT=false; if [[ "$(azs group exists -n "$RG" 2>/dev/null || true)" == "true" ]]; then BESTAAT=true; fi

if $OPRUIMEN; then
  blauw "Opruimen"
  if ! $BESTAAT; then ok "Er staat niets: ${RG} bestaat niet."; exit 0; fi
  waar "Dit haalt ${RG} helemaal weg: de app, de database en alle gegevens. Dit is niet terug te draaien."
  if [[ -n "${NEURONA_BEVESTIG:-}" ]]; then BEVESTIG="$NEURONA_BEVESTIG"; elif kan_vragen; then BEVESTIG="$(vraag "Typ ${RG} om door te gaan:")"; else BEVESTIG=""; fi
  if [[ "$BEVESTIG" != "$RG" ]]; then echo "     Niet bevestigd, er is niets verwijderd."; exit 1; fi
  doe "Verwijderen" azs group delete -n "$RG" --yes
  ok "${RG} is verwijderd"
  exit 0
fi

PG=""; if $BESTAAT; then PG="$(azs postgres flexible-server list -g "$RG" --query '[0].name' -o tsv 2>/dev/null || true)"; fi

if $CONTROLEER; then
  if $BESTAAT; then
    blauw "Wat er staat"
    ok "resource group ${RG}"
    [[ -n "$PG" ]] && ok "database ${PG}: $(azs postgres flexible-server show -g "$RG" -n "$PG" --query state -o tsv 2>/dev/null || true)" || waar "database staat er niet"
    A="$(azs containerapp show -g "$RG" -n "$APP" --query properties.configuration.ingress.fqdn -o tsv 2>/dev/null || true)"; [[ -n "$A" ]] && ok "app: https://$A" || waar "app staat er niet"
  else info "${RG} bestaat nog niet"; fi
  if (( PROBLEMEN > 0 )); then blauw "${PROBLEMEN} ding(en) om eerst op te lossen."; exit 1; fi
  blauw "Alles klaar om te beginnen. Er is niets veranderd."; exit 0
fi

# ── 2 · resource group ──────────────────────────────────────────────────────
blauw "2 · Resource group"
if ! $BESTAAT; then
  waar "Dit kost het bedrijf naar schatting 13 tot 20 euro per maand, vooral voor de database."
  if kan_vragen; then
    J="$(vraag "Neerzetten in abonnement '${SUBNAAM}'? (j/n)")"
    [[ "$J" =~ ^[jJyY] ]] || { echo "     Gestopt, er is niets aangemaakt."; exit 1; }
  fi
  doe "Resource group aanmaken" azs group create -n "$RG" -l "${REGIOS%% *}" -o none
fi
ok "${RG}"

# ── 3 · diensten ────────────────────────────────────────────────────────────
blauw "3 · Diensten van Azure aanzetten"
info "bij een nieuw abonnement duurt dit een paar minuten"
for p in Microsoft.App Microsoft.OperationalInsights Microsoft.DBforPostgreSQL; do
  doe "Dienst ${p} aanzetten" azs provider register -n "$p" --wait
  ok "$p"
done

# ── 4 · database ────────────────────────────────────────────────────────────
blauw "4 · Database"
# Bestaande wachtwoorden komen uit de app zelf, zodat je dit ook vanaf een andere
# computer opnieuw kunt draaien.
lees_geheim() { azs containerapp secret show -g "$RG" -n "$APP" --secret-name "$1" --query value -o tsv 2>/dev/null || true; }
OUDE_URL="$(lees_geheim database-url)"; AUTH="$(lees_geheim auth-secret)"; SETUPCODE="$(lees_geheim setupcode)"
DB_WW="$(sed -n 's#^postgres://[^:]*:\([^@]*\)@.*#\1#p' <<<"$OUDE_URL")"
NIEUW_WW=false; [[ -n "$DB_WW" ]] || { DB_WW="$(geheim)"; NIEUW_WW=true; }
[[ -n "$AUTH" ]] || AUTH="$(geheim)"
[[ -n "$SETUPCODE" ]] || { SETUPCODE="$(geheim)"; SETUPCODE="${SETUPCODE:0:12}"; }

pg_staat() { azs postgres flexible-server show -g "$RG" -n "$PG" --query state -o tsv 2>/dev/null || true; }
if [[ -n "$PG" ]]; then
  ok "server ${PG} bestaat"
  if $NIEUW_WW; then volhoud "Databasewachtwoord zetten" 6 azs postgres flexible-server update -g "$RG" -n "$PG" --admin-password "$DB_WW" --yes -o none; fi
else
  info "aanmaken, dit duurt 5 tot 15 minuten. Je kunt dit venster gewoon open laten staan."
  PG="neurona-${KORT}-$(geheim | tr -cd '0-9a-z' | cut -c1-5)"      # moet wereldwijd uniek zijn
  gelukt=false
  for r in $REGIOS; do
    if azs postgres flexible-server create -g "$RG" -n "$PG" -l "$r" --version 16 --tier Burstable --sku-name Standard_B1ms \
         --storage-size 32 --admin-user "$DB_GEBRUIKER" --admin-password "$DB_WW" --public-access 0.0.0.0 \
         --backup-retention 7 --yes -o none >"$LOG" 2>&1; then gelukt=true; break; fi
    regio_dicht || break
    waar "in ${r} mag dit abonnement geen database maken, ik probeer de volgende regio"
  done
  $gelukt || { melding; leg_uit "Database aanmaken"; }
fi
for ((i = 0; i < ${NEURONA_DB_WACHT:-120}; i++)); do
  S="$(pg_staat)"
  case "$S" in
    Ready) break ;;
    Stopped) info "de database stond uit, ik zet hem aan"; stil azs postgres flexible-server start -g "$RG" -n "$PG" || true ;;
    Disabled) probleem "Azure heeft de database stilgezet, meestal door de facturering." "Kijk of het abonnement nog actief is." "$ABONNEMENTEN" ;;
  esac
  (( i % 6 )) || info "database is nog niet klaar (${S:-start op}), ik wacht"
  sleep "$PAUZE"
done
[[ "$S" == Ready ]] || probleem "De database is na lang wachten nog niet klaar." "Kijk of hij op deze pagina op 'Ready' staat." "$(rgpagina)"
DBREGIO="$(azs postgres flexible-server show -g "$RG" -n "$PG" --query location -o tsv | tr '[:upper:]' '[:lower:]' | tr -d ' ')"
# De app zoekt met pg_trgm. Azure staat uitbreidingen pas toe als je ze noemt.
volhoud "Zoekfunctie in de database aanzetten" 6 azs postgres flexible-server parameter set -g "$RG" -s "$PG" -n azure.extensions --value PG_TRGM -o none
stil azs postgres flexible-server db show -g "$RG" -s "$PG" -n "$DB" || volhoud "Database inrichten" 4 azs postgres flexible-server db create -g "$RG" -s "$PG" -n "$DB" -o none
ok "database draait in ${DBREGIO}, met 7 dagen back-up"

# ── 5 · app ─────────────────────────────────────────────────────────────────
#
# De app en de tekenaar draaien samen in één Container App. De app praat met de
# tekenaar via localhost; van buiten is hij niet bereikbaar. Bij de eerste start
# maakt de app zelf de tabellen aan.
blauw "5 · App"
if ! stil azs containerapp env show -g "$RG" -n "$OMGEVING"; then
  volhoud "App-omgeving aanmaken" 4 azs containerapp env create -g "$RG" -n "$OMGEVING" -l "$DBREGIO" -o none
fi
OMG_ID="$(azs containerapp env show -g "$RG" -n "$OMGEVING" --query id -o tsv)"
OMG_DOMEIN="$(azs containerapp env show -g "$RG" -n "$OMGEVING" --query properties.defaultDomain -o tsv)"
ADRES="https://${APP}.${OMG_DOMEIN}"
EIGEN="$(azs containerapp show -g "$RG" -n "$APP" --query "properties.template.containers[?name=='app'].env[] | [?name=='APP_URL'].value | [0]" -o tsv 2>/dev/null || true)"
[[ -z "$EIGEN" || "$EIGEN" == *.azurecontainerapps.io ]] || { ADRES="$EIGEN"; info "eigen domein blijft staan: ${ADRES}"; }
[[ -z "${NEURONA_APP_URL:-}" ]] || ADRES="${NEURONA_APP_URL%/}"
YAML="$LOG.yaml"; trap 'rm -f "$YAML"' EXIT          # hier staan even wachtwoorden in
( umask 077; cat > "$YAML" <<Y
properties:
  managedEnvironmentId: ${OMG_ID}
  configuration:
    activeRevisionsMode: Single
    ingress: { external: true, targetPort: 3000, transport: auto, allowInsecure: false }
    secrets:
      - { name: database-url, value: "postgres://${DB_GEBRUIKER}:${DB_WW}@${PG}.postgres.database.azure.com:5432/${DB}?sslmode=require" }
      - { name: auth-secret, value: "${AUTH}" }
      - { name: setupcode, value: "${SETUPCODE}" }
  template:
    containers:
      - name: app
        image: ${APP_IMAGE}
        resources: { cpu: 0.5, memory: 1.0Gi }
        env:
          - { name: DATABASE_URL, secretRef: database-url }
          - { name: AUTH_SECRET, secretRef: auth-secret }
          - { name: NEURONA_SETUPCODE, secretRef: setupcode }
          - { name: PAND_URL, value: "http://localhost:4100" }
          - { name: APP_URL, value: "${ADRES}" }
          - { name: NEURONA_VERSIE, value: "$(date +%Y%m%d%H%M%S)" }
      - name: tekenaar
        image: ${TEKENAAR_IMAGE}
        resources: { cpu: 0.25, memory: 0.5Gi }
        env:
          - { name: PORT, value: "4100" }
    scale: { minReplicas: 0, maxReplicas: 3 }
Y
)
if stil azs containerapp show -g "$RG" -n "$APP"; then
  volhoud "App bijwerken" 4 azs containerapp update -g "$RG" -n "$APP" --yaml "$YAML" -o none
else
  volhoud "App starten" 4 azs containerapp create -g "$RG" -n "$APP" --environment "$OMGEVING" --yaml "$YAML" -o none
fi
rm -f "$YAML"; unset DB_WW OUDE_URL
ok "app en tekenaar staan er"

# ── 6 · proef ───────────────────────────────────────────────────────────────
blauw "6 · Werkt het echt?"
CODE=""
for ((i = 0; i < 36; i++)); do
  CODE="$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "${ADRES}/setup" || true)"
  [[ "$CODE" =~ ^(200|30[0-9])$ ]] && break
  sleep "$PAUZE"
done
case "$CODE" in
  200|30[0-9]) ok "${ADRES} antwoordt, en de database doet mee" ;;
  000|"") probleem "${ADRES} is niet bereikbaar." "Wacht een paar minuten en draai het script opnieuw. Bij een eigen domein: controleer de DNS." "$(rgpagina)" ;;
  *) probleem "De app geeft een foutmelding (${CODE})." "Open de app '${APP}' op deze pagina, kies Log stream en lees de laatste regels." "$(rgpagina)" ;;
esac
rm -f "$LOG"

blauw "Klaar"
info "Adres:       ${ADRES}"
info "Setup-code:  ${SETUPCODE}   (alleen nodig bij het inrichten)"
info "Voor de AI:  ${ADRES}/api/mcp"
info ""
info "Open het adres, vul de setup-code in en maak je account."
info "Bijwerken: draai dit script opnieuw.   Weghalen: bash azure.sh ${BEDRIJF} --opruimen"
