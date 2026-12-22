import { appAdres } from "@/lib/adres";
export const dynamic = "force-dynamic";

// RFC 9728 Protected Resource Metadata — tells MCP clients "my authorization
// server is Neurona" so they know where to register and get tokens.
export function GET() {
  const base = appAdres();
  return Response.json(
    {
      resource: `${base}/api/mcp`,
      authorization_servers: [base],
      scopes_supported: ["context.read", "context.write"],
      bearer_methods_supported: ["header"],
      resource_documentation: `${base}/connect`,
    },
    { headers: { "Access-Control-Allow-Origin": "*" } },
  );
}
