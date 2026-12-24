/** Schema's waarmee een link code uitvoert of een lokaal bestand opent. */
const NOOIT = new Set(["javascript:", "data:", "vbscript:", "blob:", "file:", "filesystem:", "about:", "view-source:"]);
const LOKAAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Mag een AI-programma hiernaar terug? Iedereen kan zich aanmelden als programma,
 * en de app maakt van dit adres een link. Dus: https, http alleen op je eigen
 * computer, of het eigen adres van een geïnstalleerd programma (cursor://…).
 */
export function veiligTerugadres(adres: string): boolean {
  let u: URL;
  try {
    u = new URL(adres);
  } catch {
    return false;
  }
  if (u.username || u.password) return false;
  if (u.protocol === "https:") return true;
  if (u.protocol === "http:") return LOKAAL.has(u.hostname);
  return !NOOIT.has(u.protocol) && adres.toLowerCase().startsWith(`${u.protocol}//`);
}
