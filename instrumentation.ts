/**
 * Officium Neurona bouwt zichzelf op: bij elke start worden de migraties
 * gedraaid (idempotent). Een lege database is dus genoeg; de rest gebeurt
 * in het setup-scherm (/setup) zodra iemand de app opent.
 *
 * Zet NEURONA_AUTO_MIGRATE=false als je migraties liever los draait.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEURONA_AUTO_MIGRATE === "false") return;
  if (!process.env.DATABASE_URL) {
    console.warn("[neurona] DATABASE_URL ontbreekt: geen migraties gedraaid.");
    return;
  }
  const { migreer } = await import("./lib/db/auto-migrate");
  await migreer();
}
