import { appAdres } from "@/lib/adres";
import { principalFromRequest } from "@/lib/auth/bearer";
import { loadPrincipal } from "@/lib/auth/principal";
import { forTenant } from "@/lib/db";
import { handleMessages } from "@/lib/mcp/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version",
};

function unauthorized() {
  const base = appAdres();
  const resourceMeta = `${base}/.well-known/oauth-protected-resource`;
  return new Response(JSON.stringify({ error: "invalid_token" }), {
    status: 401,
    headers: {
      ...CORS,
      "Content-Type": "application/json",
      "WWW-Authenticate": `Bearer resource_metadata="${resourceMeta}"`,
    },
  });
}

export async function POST(req: Request) {
  const identity = await principalFromRequest(req);
  if (!identity) return unauthorized();
  // Rol en lidmaatschap vers uit de database: een ingetrokken toegang of een
  // gewijzigde rol geldt direct, niet pas als het token verloopt.
  const principal = await loadPrincipal(identity.principal.userId, identity.principal.tenantId);
  if (!principal) return unauthorized();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400, headers: CORS });
  }

  const ctx = forTenant(principal.tenantId);
  const result = await handleMessages(body, {
    ctx,
    principal,
    client: identity.client,
  });

  // Notifications-only batch → 202 with no body (Streamable HTTP convention).
  if (result === null) return new Response(null, { status: 202, headers: CORS });
  return Response.json(result, { headers: CORS });
}

// Stateless server: no server-initiated SSE stream.
export async function GET() {
  return new Response("Method Not Allowed", { status: 405, headers: { ...CORS, Allow: "POST" } });
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
