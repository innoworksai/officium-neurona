import { randomBytes } from "node:crypto";
import { veiligTerugadres } from "@/lib/auth/terugadres";
import { systemDb } from "@/lib/db";
import { oauthClients } from "@/lib/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type" };

// RFC 7591 Dynamic Client Registration. Public clients (PKCE, no secret) — the
// path Claude uses today. Returns a client_id the client then uses at /authorize.
export async function POST(req: Request) {
  let body: { client_name?: string; redirect_uris?: string[] };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid_request" }, { status: 400, headers: CORS });
  }
  const redirectUris = Array.isArray(body.redirect_uris) ? body.redirect_uris.filter((u) => typeof u === "string") : [];
  if (redirectUris.length === 0 || !redirectUris.every(veiligTerugadres))
    return Response.json({ error: "invalid_redirect_uri" }, { status: 400, headers: CORS });

  const clientId = `neurona_${randomBytes(16).toString("hex")}`;
  const name = (body.client_name ?? "MCP client").slice(0, 120);
  await systemDb.insert(oauthClients).values({ id: clientId, name, redirectUris });

  return Response.json(
    {
      client_id: clientId,
      client_name: name,
      redirect_uris: redirectUris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
    { status: 201, headers: CORS },
  );
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: { ...CORS, "Access-Control-Allow-Methods": "POST, OPTIONS" } });
}
