import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { appAdres } from "@/lib/adres";
import { veiligTerugadres } from "./terugadres";
import { systemDb } from "@/lib/db";
import { oauthClients } from "@/lib/db/schema";

export async function getClient(clientId: string) {
  const [c] = await systemDb.select().from(oauthClients).where(eq(oauthClients.id, clientId)).limit(1);
  return c ?? null;
}

export function redirectUriAllowed(client: { redirectUris: string[] }, uri: string): boolean {
  return client.redirectUris.includes(uri) && veiligTerugadres(uri);
}

/** Best-effort client classification from its registered name. */
export function classifyClient(name: string): "chatgpt" | "claude" | "other" {
  const n = name.toLowerCase();
  if (n.includes("chatgpt") || n.includes("openai")) return "chatgpt";
  if (n.includes("claude") || n.includes("anthropic")) return "claude";
  return "other";
}

/** PKCE S256 check: base64url(sha256(verifier)) === challenge. */
export function verifyPkceS256(verifier: string, challenge: string): boolean {
  const hash = createHash("sha256").update(verifier).digest("base64url");
  return hash === challenge;
}

export function appUrl(): string {
  return appAdres();
}
