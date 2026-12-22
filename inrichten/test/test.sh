#!/usr/bin/env bash
#
# Speelt na wat er bij gcp.sh en azure.sh mis kan gaan, met een nagemaakte gcloud
# en az. Er wordt niets aangemaakt en er is geen account nodig.
#
#   bash inrichten/test/test.sh
#
set -u
HIER="$(cd "$(dirname "$0")" && pwd)"; MAP="$(cd "$HIER/.." && pwd)"
chmod +x "$HIER"/nep/*
BASIS="$(mktemp -d)"; trap 'rm -rf "$BASIS"' EXIT
export NEURONA_JA=1 NEURONA_PAUZE=0 NEURONA_DB_WACHT=8 TMPDIR="$BASIS"
GOED=0; MIS=0; WOLK=""; UIT=""; CODE=0
draai() { UIT="$(PATH="$HIER/nep:/usr/bin:/bin" G="$G" T="$T" bash "$MAP/$WOLK.sh" proef "$@" 2>&1 </dev/null)"; CODE=$?; }
geval() { G="$1"; T="$BASIS/$WOLK.$1.$RANDOM"; mkdir -p "$T"; NAAM="$WOLK · $1"; }
goed() { GOED=$((GOED + 1)); }
mis() { MIS=$((MIS + 1)); printf '✕ %s: %s\n' "$NAAM" "$1"; printf '%s\n' "$UIT" | tail -14 | sed 's/^/    /'; }
code() { [[ $CODE == "$1" ]] && goed || mis "exitcode $CODE in plaats van $1"; }
zegt() { grep -qF -- "$1" <<<"$UIT" && goed || mis "zegt niet: $1"; }
zwijgt() { grep -qF -- "$1" <<<"$UIT" && mis "zegt ten onrechte: $1" || goed; }
wel() { [[ -e "$T/$1" ]] && goed || mis "had $1 moeten maken"; }
niet() { [[ ! -e "$T/$1" ]] && goed || mis "had $1 niet mogen maken"; }
klopt() { if eval "$1"; then goed; else mis "$2"; fi; }
stopt() { geval "$1"; draai; code 1; zegt "$2"; [[ -z "${3:-}" ]] || zegt "$3"; niet onbekend; }

# ── Google ──────────────────────────────────────────────────────────────────
WOLK=gcp; C=https://console.cloud.google.com
geval schoon; draai; code 0; zegt "https://officium-neurona-123456789.europe-west4.run.app"; zegt "Setup-code:"; niet onbekend
klopt '! grep -q "config set" "$T/gcloud.log"' "verandert je eigen gcloud-instellingen"
klopt 'grep -q -- "--startup-probe" "$T/app"' "tekenaar zonder startcontrole"
n=$(( $(wc -l < "$T/versies") )); oud="$(cat "$T/v.neurona-db-wachtwoord")"; : > "$T/gcloud.log"; draai; code 0
klopt '(( $(wc -l < "$T/versies") == '"$n"' ))' "tweede keer: nieuwe wachtwoorden"
klopt '[[ "$(cat "$T/v.neurona-db-wachtwoord")" == "'"$oud"'" ]]' "tweede keer: wachtwoord veranderd"
klopt '! grep -qE "projects create|instances create|secrets create" "$T/gcloud.log"' "tweede keer: maakt dingen dubbel"
echo https://kaart.bedrijf.nl > "$T/appurl"; draai; code 0; zegt "Adres:       https://kaart.bedrijf.nl"
NEURONA_BEVESTIG=fout draai --opruimen; code 1; niet verwijderd
draai --opruimen; code 1; niet verwijderd
NEURONA_BEVESTIG=neurona-proef draai --opruimen; code 0; wel verwijderd
stopt geen-facturering "nog geen facturering ingesteld" "$C/billing"; niet project
stopt factuur-dicht "factuuraccount staat uit" "$C/billing/AAA-111"; niet project
stopt meer-facturen "Ik kies niet zelf wie er betaalt" "NEURONA_FACTUURACCOUNT="; niet project
NEURONA_FACTUURACCOUNT=BBB-222; export NEURONA_FACTUURACCOUNT; geval meer-facturen; draai; code 0; klopt 'grep -q BBB-222 "$T/gekoppeld"' "verkeerd factuuraccount"; unset NEURONA_FACTUURACCOUNT
stopt factuur-rechten "geen rechten" "$C/iam-admin/iam"; niet project
stopt factuurlimiet "niet meer projecten aan dit factuuraccount" "billing_quota_increase"
stopt factuur-blijft-uit "staat niet aan" "$C/billing/linkedaccount?project=neurona-proef"
stopt facturering-weg "facturering van dit project staat niet aan" "$C/billing/linkedaccount?project=neurona-proef"
stopt niet-ingelogd "niet (meer) ingelogd" "gcloud auth login"
stopt inlog-verlopen "niet (meer) ingelogd" "gcloud auth login"
stopt oude-gcloud "te oud" "gcloud components update"
stopt voorwaarden "voorwaarden van Google Cloud" "$C"
stopt projectlimiet "niet meer projecten maken" "project_quota_increase"
stopt geen-rechten "geen rechten" "Eigenaar"
stopt netwerk "niet bereikbaar" "status.cloud.google.com"
stopt regel "constraints/sql.restrictPublicIp" "$C/iam-admin/orgpolicies?project=neurona-proef"
stopt db-mislukt "niet aanmaken" "$C/sql/instances?project=neurona-proef"
stopt db-stil "stilgezet" "$C/billing/linkedaccount?project=neurona-proef"
stopt db-eeuwig "nog niet klaar" "$C/sql/instances?project=neurona-proef"
stopt image-weg "niet worden opgehaald" "Innoworks"
stopt app-start-niet "de app start niet" "$C/run/detail/europe-west4/officium-neurona/logs?project=neurona-proef"
stopt site-403 "laat bezoekers niet toe" "/security?project=neurona-proef"
stopt site-500 "foutmelding (500)" "/logs?project=neurona-proef"
stopt site-weg "is niet bereikbaar"
geval naam-bezet; draai; code 0; zegt "al bezet"; klopt 'grep -qE "^neurona-proef-.{4}$" "$T/project"' "geen andere naam"
geval prullenbak; draai; code 0; zegt "prullenbak"
geval traag; draai; code 0; geval onderbroken; draai; code 0; geval geheim-traag; draai; code 0
geval invoker-regel; draai; code 0; klopt 'grep -q -- "--allow-unauthenticated" "$T/app"' "geen tweede poging"
geval geen-facturering; draai --controleer; code 1; zegt "$C/billing"; zegt "eerst op te lossen"; niet project
geval schoon; draai --controleer; code 0; zegt "Er is niets veranderd"; niet project
geval meer-facturen; draai --controleer; code 0; zegt "Klant B"; niet project

# ── Azure ───────────────────────────────────────────────────────────────────
WOLK=azure; A=https://portal.azure.com; S="$A/#blade/Microsoft_Azure_Billing/SubscriptionsBlade"
geval schoon; draai; code 0; zegt "https://officium-neurona.zee.westeurope.azurecontainerapps.io"; zegt "Setup-code:"; niet onbekend
klopt '[[ "$(cat "$T/ext")" == PG_TRGM ]]' "zoekuitbreiding niet aangezet"
klopt '[[ "$(cat "$T/yamlrechten")" == 600 ]]' "bestand met wachtwoorden is leesbaar voor anderen"
klopt '[[ -z "$(find "$BASIS" -maxdepth 1 -name "*.yaml")" ]]' "bestand met wachtwoorden blijft staan"
klopt 'grep -q "neurona:$(cat "$T/ww")@" "$T/app"' "app en database hebben een ander wachtwoord"
ww="$(cat "$T/ww")"; : > "$T/az.log"; draai; code 0
klopt '[[ "$(cat "$T/ww")" == "'"$ww"'" ]] && grep -q "neurona:'"$ww"'@" "$T/app"' "tweede keer: wachtwoord veranderd"
klopt '! grep -qE "group create|server create|env create|db create" "$T/az.log"' "tweede keer: maakt dingen dubbel"
klopt '! grep -q "account set" "$T/az.log"' "verandert je eigen az-instelling"
echo https://kaart.bedrijf.nl > "$T/eigen"; draai; code 0; zegt "Adres:       https://kaart.bedrijf.nl"
NEURONA_BEVESTIG=fout draai --opruimen; code 1; niet verwijderd
NEURONA_BEVESTIG=rg-neurona-proef draai --opruimen; code 0; wel verwijderd
stopt geen-abonnement "nog geen Azure-abonnement" "$S"
stopt proef-op "staat stil (Disabled)" "$S"; niet rg
stopt gewaarschuwd "staat stil (Warned)" "$S"; niet rg
stopt meer-abonnementen "Ik kies niet zelf wie er betaalt" "NEURONA_ABONNEMENT="; niet rg
export NEURONA_ABONNEMENT="Klant B"; geval meer-abonnementen; draai; code 0; klopt 'grep -q "group create.*--subscription S2" "$T/az.log"' "verkeerd abonnement"; unset NEURONA_ABONNEMENT
geval achterstand; draai; code 0; zegt "openstaande rekening"; zegt "$S"
geval proef; draai; code 0; zegt "gratis proefabonnement"
stopt niet-ingelogd "niet (meer) ingelogd" "az login"
stopt inlog-verlopen "inlog bij Microsoft is verlopen" "az login"
stopt geen-rechten "geen rechten" "Contributor"
stopt regel "regel van de organisatie" "PolicyMenuBlade"
stopt alle-regios-dicht "in geen van deze regio's" "newsupportrequest"
stopt limiet "een limiet van Azure" "myQuotas"
stopt omgeving-limiet "geen extra app-omgeving" "myQuotas"
stopt db-stil "stilgezet" "$S"
stopt image-weg "niet worden opgehaald" "Innoworks"
stopt site-500 "foutmelding (500)" "resourceGroups/rg-neurona-proef"
stopt site-weg "is niet bereikbaar"
geval regio-dicht; draai; code 0; zegt "ik probeer de volgende regio"; klopt '[[ "$(cat "$T/regio")" == swedencentral ]]' "verkeerde regio"
geval traag; draai; code 0; geval db-uit; draai; code 0; zegt "stond uit"
geval schoon; touch "$T/rg"; echo neurona-proef-abc > "$T/pg"; echo westeurope > "$T/regio"; echo kwijt > "$T/ww"; draai; code 0
klopt 'grep -q "neurona:$(cat "$T/ww")@" "$T/app" && [[ "$(cat "$T/ww")" != kwijt ]]' "afgebroken installatie: wachtwoord niet hersteld"
geval proef-op; draai --controleer; code 1; zegt "$S"; niet rg
geval schoon; draai --controleer; code 0; zegt "Er is niets veranderd"; niet rg

# ── zonder gcloud of az ─────────────────────────────────────────────────────
mkdir -p "$BASIS/kaal"; for c in bash cat tr cut sed grep mktemp head base64 rm dirname awk; do ln -sf "$(command -v $c)" "$BASIS/kaal/$c"; done
for WOLK in gcp azure; do geval kaal; UIT="$(PATH="$BASIS/kaal" bash "$MAP/$WOLK.sh" proef 2>&1 </dev/null)"; CODE=$?; code 1; zegt "ontbreekt"; zegt "https://shell."; done

printf '\n%s controles goed, %s mis\n' "$GOED" "$MIS"; [[ $MIS == 0 ]]
