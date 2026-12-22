# Officium Neurona

**Zet je bedrijf in kaart. Zie waar het brandt.**

Een gratis, open source database met de structuur van je bedrijf, gevuld met wat nu in de hoofden van je mensen zit. Je eigen AI (Claude, ChatGPT of Copilot) leest en schrijft erin. Waar het vastzit, gaat een lampje aan.

Een gratis dienst van [Innoworks.ai](https://innoworks.ai). MIT-licentie.

---

## Wat het is

**De kaart: vijf delen, één structuur**

| Deel | Wat erin staat |
|---|---|
| Koers | Waar je heen wilt en de afspraken die altijd gelden |
| Afdelingen | Per afdeling één eigenaar en waarvoor hij er is |
| Processen | Aanleiding, resultaat, stappen en wie wat doet, plus AI-kansen |
| Mensen | Wie je hebt en wat ze kunnen |
| Systemen | Welke tools, wie de eigenaar is en welke data waar staat |

Plus een **kennisbank** voor werkwijzen, afspraken en uitleg die niet in de kaart passen.

**De lampjes: vaste regels, geen gok**

1. Afdeling of proces zonder eigenaar
2. Kennis bij één persoon
3. Iemand op meer dan twee stoelen (eigenaar in meer dan twee afdelingen)
4. Systeem zonder eigenaar
5. Elke week hetzelfde handwerk

**Geen eigen AI.** Neurona is een database met een MCP-koppeling. De AI die de klant al heeft, doet het interview en schrijft de kaart vol. Er gaat geen data naar Innoworks of naar een AI-dienst die de klant niet zelf gekozen heeft.

**Rollen.** Beheerder (alles), lid (kaart en kennis bewerken), lezer (alleen lezen). Rollen gelden in de app én voor de AI die namens iemand werkt. Toegang intrekken werkt direct, ook voor een gekoppelde AI.

## Het huisje

De kaart verschijnt als een pand: afdelingen als kamers, de koers bovenin, systemen in de kelder, één gloed waar het brandt. Het pand wordt getekend door **de tekenaar**: een gesloten programma van Innoworks dat als eigen container naast deze app draait, bij de klant zelf.

- Er gaat niets naar Innoworks. De tekenaar draait in je eigen omgeving en belt nooit naar huis.
- De tekenaar werkt met een **licentie** van Innoworks (gratis aan te vragen met een mailadres, of betaald). Hij controleert die zelf, zonder internet. Een beheerder vult hem in onder **Instellen → Het huisje**.
- Ook de tekenaar krijgt alleen een anonieme vorm (zie `lib/pand/contract.ts`): aantallen en ja/nee, met nummers die bij elk verzoek anders zijn. De namen zet deze app er zelf in.
- Zonder licentie, met een verlopen licentie of als de tekenaar niet draait, toont de app de lampjes als lijst. Je gegevens werken altijd.

## Neerzetten

Eén container voor de app (webapp, inloggen, OAuth en MCP), één Postgres, en de tekenaar van het huisje ernaast. De app maakt bij de eerste start zelf de tabellen aan en opent dan het inrichtscherm. Kies wat bij de klant past:

| Route | Voor wie | Uitleg |
|---|---|---|
| Railway-knop | Geen techniek in huis, gratis proberen | [inrichten/railway.md](inrichten/railway.md) |
| VPS-script | Eigen server of IT'er | hieronder |
| Vercel (betaald) | Zit al op Vercel | [inrichten/vercel.md](inrichten/vercel.md) |
| Google Cloud, Azure | Alles in de eigen cloud | hieronder |

### Eigen server (VPS of VM met Linux)

Eén regel op de server. Laat eerst een A-record van je domein naar de server wijzen.

```bash
curl -fsSL https://raw.githubusercontent.com/innoworksai/officium-neurona/main/inrichten/vps.sh | sudo bash -s -- kaart.bedrijf.nl
```

Het script installeert Docker, maakt sterke wachtwoorden, start alles, regelt HTTPS en laat
het adres en de setup-code zien. Nog een keer draaien is bijwerken. Zonder domein gebruikt het
een tijdelijk adres via sslip.io, om te proberen. Alleen kijken: `--controleer`.

### Google Cloud

Open [Google Cloud Shell](https://shell.cloud.google.com) en plak:

```bash
curl -fsSLO https://raw.githubusercontent.com/innoworksai/officium-neurona/main/inrichten/gcp.sh
bash gcp.sh mijnbedrijf --controleer   # kijkt of alles klopt, verandert niets
bash gcp.sh mijnbedrijf
```

Maakt een eigen project met Cloud SQL, Secret Manager en Cloud Run.

### Microsoft Azure

Open [Azure Cloud Shell](https://shell.azure.com), kies Bash en plak:

```bash
curl -fsSLO https://raw.githubusercontent.com/innoworksai/officium-neurona/main/inrichten/azure.sh
bash azure.sh mijnbedrijf --controleer   # kijkt of alles klopt, verandert niets
bash azure.sh mijnbedrijf
```

Maakt een resource group met PostgreSQL Flexible Server en Container Apps, in het abonnement van de klant.

Bij beide scripts: gaat er iets mis, bijvoorbeeld omdat de facturering niet is ingesteld, dan zegt het script
wat je moet doen en op welke pagina. Opnieuw draaien gaat verder waar het bleef en is ook de manier om bij te
werken. Alles weer weghalen: `--opruimen`.

### Laptop of ontwikkelen (Docker)

```bash
cp .env.example .env    # zet AUTH_SECRET en APP_URL
docker compose up -d
```

Open `http://localhost:3000`.

### Elke andere plek

Werkt overal waar een Node-container en Postgres 14+ draaien (Vercel + Neon of Supabase, Railway, Render, Hetzner). Zet deze variabelen:

| Variabele | Wat |
|---|---|
| `DATABASE_URL` | Postgres-verbinding |
| `AUTH_SECRET` | `openssl rand -base64 32` |
| `APP_URL` | Het publieke adres van de installatie. Niet nodig op Railway en Vercel |
| `DATABASE_URL_UNPOOLED` | Optioneel: directe verbinding voor het opbouwen van de tabellen. Neon zet hem zelf |
| `NEURONA_SETUPCODE` | Aanbevolen als het adres publiek is: alleen wie deze code heeft, wordt de eerste beheerder |
| `DATABASE_SOCKET` | Alleen voor Cloud SQL via unix-socket |
| `PAND_URL` | Adres van de tekenaar (docker compose: `http://pand:4100`) |
| `NEURONA_TEKENAAR_IMAGE` | Optioneel: andere versie van de tekenaar |

## Koppelen aan je AI

Het MCP-adres is `<APP_URL>/api/mcp`. Inloggen gaat via OAuth 2.1 met PKCE en dynamische registratie, dus de klant plakt alleen het adres.

- **Claude:** Instellingen → Connectors → Aangepaste connector toevoegen
- **ChatGPT:** Instellingen → Apps en connectors → Maken (ontwikkelaarsmodus)
- **Copilot Studio:** Tools → Model Context Protocol

Zeg daarna: *"Breng ons bedrijf in kaart met Officium Neurona."* De AI haalt het interview op (`start_interview` of de prompt `interview`) en schrijft na elk antwoord weg.

**MCP-tools:** `kaart_overzicht`, `lampjes`, `start_interview`, `koers_opslaan`, `afdeling_opslaan`, `mens_opslaan`, `proces_opslaan`, `systeem_opslaan`, `kaart_verwijderen`, `search`, `fetch`, plus de kennisbank (`list_files`, `read_file`, `create_file`, `update_file`, `delete_file`, `move_file`, `append_log`).

## Ontwikkelen

```bash
docker run -d --name neurona-pg -e POSTGRES_USER=neurona -e POSTGRES_PASSWORD=neurona -p 5432:5432 postgres:16-alpine
cp .env.example .env     # vul AUTH_SECRET in
npm install
npm run dev
```

```bash
npm run typecheck && npm test && npm run build
bash inrichten/test/test.sh   # speelt na wat er bij Google en Azure mis kan gaan
```

Schema wijzigen: pas `lib/db/schema.ts` aan en draai `npm run db:generate`. De nieuwe migratie draait vanzelf bij de volgende start.

## Hoe het in elkaar zit

```
app/(app)/          de schermen: kaart, koers, afdelingen, processen, mensen, systemen, kansen, kennisbank, beheer
app/api/mcp         het MCP-endpoint (Streamable HTTP, stateless, bearer-token)
app/api/oauth       OAuth 2.1-server voor Claude, ChatGPT en Copilot
lib/kaart/          model, opslag, lampjes, interview
lib/context-engine/ de kennisbank (markdown in Postgres, met versies en mapbeveiliging)
lib/acl/            één functie die beslist wat iemand mag zien
inrichten/          vps.sh, gcp.sh, azure.sh, en de uitleg voor Railway en Vercel
instrumentation.ts  migraties bij het starten
```

Elke wijziging, uit de app of van een AI, schrijft een regel in `audit_log`: wie, via welke client, wat.
