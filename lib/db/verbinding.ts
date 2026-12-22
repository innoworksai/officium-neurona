import postgres from "postgres";

/**
 * Eén plek om met Postgres te verbinden. Normaal is DATABASE_URL genoeg.
 * Op Google Cloud Run loopt Cloud SQL via een unix-socket: zet dan ook
 * DATABASE_SOCKET=/cloudsql/<project>:<regio>:<instance>.
 */
export function verbind(max: number, url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL ontbreekt. Kopieer .env.example naar .env.");
  const socket = process.env.DATABASE_SOCKET;
  return postgres(url, {
    max,
    prepare: false,
    onnotice: () => {},
    ...(socket ? { path: `${socket.replace(/\/+$/, "")}/.s.PGSQL.5432` } : {}),
  });
}
