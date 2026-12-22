# Vercel: betaalde optie

Voor bedrijven die al op Vercel zitten. Zakelijk gebruik mag niet op het gratis
Hobby-plan (voorwaarden, artikel 4). Dus Pro: $20 per maand, plus gebruik en de database.

`vercel.json` in de hoofdmap zet twee diensten neer, in Frankfurt (`fra1`):

- **app**: de Next.js-app, met het publieke adres.
- **tekenaar**: de container van Innoworks, alleen bereikbaar voor de app.
  Vercel geeft het interne adres zelf door als `PAND_URL`.

De database komt van Neon of Supabase, via de Vercel Marketplace.

## Neerzetten

1. **Add New → Project** en kies de repo `officium-neurona`.
2. Tabblad **Storage** → **Neon** → regio Frankfurt → koppel aan het project.
   Vercel vult dan zelf `DATABASE_URL` en `DATABASE_URL_UNPOOLED`.
3. **Settings → Environment Variables**:

   | Variabele | Waarde |
   |---|---|
   | `AUTH_SECRET` | uitkomst van `openssl rand -base64 32` |
   | `NEURONA_SETUPCODE` | een eigen code, bijvoorbeeld 12 tekens |

   Laat **Enable access to System Environment Variables** aan staan: daar haalt de app
   zijn eigen adres uit. Bij een eigen domein mag ook `APP_URL=https://kaart.bedrijf.nl`.
4. **Deploy**. De app maakt bij de eerste start zelf de tabellen aan.
5. Het adres openen, de setup-code invullen en een account maken.

## Let op

- *Services* en *Container Runtime* zijn bij Vercel nog in bèta (december 2026).
- Dit is nog niet echt op Vercel gedraaid. Het moet eerst één keer op een testproject,
  met de tekenaar gepubliceerd.
- Neem bij Supabase als database de *pooler*-verbinding, en zet de Data API uit: de app
  gebruikt hem niet, en de tabellen hebben geen RLS.
