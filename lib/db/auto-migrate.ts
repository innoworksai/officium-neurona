import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { verbind } from "./verbinding";

/** Willekeurig vast getal: het slot waarop gelijktijdige starts op elkaar wachten. */
const SLOT = 7265091;

export async function migreer(): Promise<void> {
  // Neon en Vercel geven naast de gedeelde verbinding ook een directe mee. Het
  // slot hieronder heeft die directe nodig.
  const sql = verbind(1, process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL);
  try {
    // Starten er twee tegelijk (Vercel, Cloud Run), dan bouwt er maar één.
    await sql`select pg_advisory_lock(${SLOT})`;
    await migrate(drizzle(sql), { migrationsFolder: path.join(process.cwd(), "drizzle") });
    console.log("[neurona] database is bij");
  } finally {
    await sql.end(); // geeft ook het slot vrij
  }
}
