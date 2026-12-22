import type { Principal } from "@/lib/acl/authorize";
import type { ActorClient, Role } from "@/lib/constants";
import { ROLES } from "@/lib/constants";
import { verifyAccessToken } from "./jwt";

export type BearerIdentity = {
  principal: Principal;
  client: ActorClient; // 'chatgpt' | 'claude' | 'other'
};

/**
 * Verify the Authorization: Bearer <jwt> header for the MCP endpoint. Returns
 * null on any failure → the route answers 401 + WWW-Authenticate so clients
 * re-run the OAuth flow.
 */
export async function principalFromRequest(req: Request): Promise<BearerIdentity | null> {
  const header = req.headers.get("authorization") ?? "";
  const m = header.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  try {
    const claims = await verifyAccessToken(m[1]);
    const role: Role = (ROLES as readonly string[]).includes(claims.roles[0])
      ? (claims.roles[0] as Role)
      : "readonly";
    return {
      principal: { userId: claims.sub, tenantId: claims.tid, role, groups: claims.groups },
      client: claims.client,
    };
  } catch {
    return null;
  }
}
