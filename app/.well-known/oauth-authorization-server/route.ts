import { appAdres } from "@/lib/adres";
export const dynamic = "force-dynamic";

// RFC 8414 Authorization Server Metadata. We are the AS for MCP clients.
// DCR (Claude today) + public clients with PKCE (S256). CIMD is the ChatGPT
// path and reuses the same authorize/token endpoints.
export function GET() {
  const base = appAdres();
  return Response.json(
    {
      issuer: base,
      authorization_endpoint: `${base}/api/oauth/authorize`,
      token_endpoint: `${base}/api/oauth/token`,
      registration_endpoint: `${base}/api/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: ["context.read", "context.write"],
    },
    { headers: { "Access-Control-Allow-Origin": "*" } },
  );
}
