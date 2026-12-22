/**
 * Het publieke adres van deze installatie, zonder slash aan het eind.
 *
 * APP_URL gaat altijd voor. Zonder APP_URL gebruiken we het adres dat Railway
 * of Vercel zelf meegeeft, zodat een klant daar niets hoeft in te vullen.
 */
export function appAdres(env: Record<string, string | undefined> = process.env): string {
  const domein = env.RAILWAY_PUBLIC_DOMAIN || env.VERCEL_PROJECT_PRODUCTION_URL;
  const adres = env.APP_URL || (domein ? `https://${domein}` : "http://localhost:3000");
  return adres.replace(/\/+$/, "");
}
