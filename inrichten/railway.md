# Railway: één knop

De klant klikt op de knop en krijgt drie diensten in zijn eigen Railway-account:
de app, de database en de tekenaar. Hij hoeft niets in te vullen.

| | Gratis | Hobby ($5 per maand) |
|---|---|---|
| Past het? | Ja: 3 diensten, 0,5 GB geheugen per dienst | Ja |
| Altijd aan | Nee, valt in slaap bij stilstand | Ja |
| Regio Amsterdam | Niet te kiezen | Ja |

(Railway-documentatie, gelezen op 22 december 2026.)

## Het sjabloon maken (eenmalig, Innoworks)

Eerst moeten de repo `innoworksai/officium-neurona` en de image
`ghcr.io/innoworksai/officium-tekenaar:0.2` openbaar staan.

Railway → Workspace settings → Templates → **New Template**, en voeg drie diensten toe:

### 1. `Postgres`
Kies de standaard Postgres van Railway. Niets aanpassen.

### 2. `tekenaar`
Bron: Docker Image `ghcr.io/innoworksai/officium-tekenaar:0.2`. Geen publiek adres.

| Variabele | Waarde |
|---|---|
| `PORT` | `4100` |

### 3. `neurona`
Bron: GitHub `innoworksai/officium-neurona`. Railway bouwt hem met de `Dockerfile`.
Zet **Public Networking (HTTP)** aan op poort `3000` en zet het healthcheck-pad op
`/.well-known/oauth-protected-resource` (dat geeft altijd 200, ook vóór het inrichten).

| Variabele | Waarde |
|---|---|
| `PORT` | `3000` |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `AUTH_SECRET` | `${{secret(48)}}` |
| `NEURONA_SETUPCODE` | `${{secret(12, "abcdefghjkmnpqrstuvwxyz23456789")}}` |
| `PAND_URL` | `http://${{tekenaar.RAILWAY_PRIVATE_DOMAIN}}:4100` |

`APP_URL` is niet nodig: de app gebruikt vanzelf `RAILWAY_PUBLIC_DOMAIN`. Neemt de klant een
eigen domein, zet dan `APP_URL=https://kaart.bedrijf.nl`.

Zet het sjabloon daarna één keer zelf neer, en publiceer het pas als dat zonder ingrepen lukt.

## De knop

Vul de code van het sjabloon in op de plek van `CODE`:

```md
[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/new/template/CODE?utm_medium=integration&utm_source=button&utm_campaign=officium-neurona)
```

## Wat de klant doet

1. Op de knop klikken en op **Deploy**.
2. Wachten tot de drie diensten groen zijn.
3. In `neurona` → **Variables** de `NEURONA_SETUPCODE` kopiëren.
4. Het adres openen, de code invullen en een account maken.
