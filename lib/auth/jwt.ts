import { SignJWT, jwtVerify } from "jose";
import { appAdres } from "@/lib/adres";

// Access tokens issued by our OAuth AS to MCP clients. HS256 with AUTH_SECRET.
// Claims mirror bouwplan §3.2.

export type AccessClaims = {
  sub: string; // user id
  tid: string; // tenant id
  roles: string[];
  groups: string[];
  client: "chatgpt" | "claude" | "other";
  jti: string;
};

function secret(): Uint8Array {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET is not set");
  return new TextEncoder().encode(s);
}

/** The canonical resource indicator (RFC 8707 audience) for our MCP endpoint. */
export function mcpAudience(): string {
  const base = appAdres();
  return `${base.replace(/\/+$/, "")}/api/mcp`;
}

export async function signAccessToken(claims: AccessClaims, ttlSeconds = 3600): Promise<string> {
  return new SignJWT({
    tid: claims.tid,
    roles: claims.roles,
    groups: claims.groups,
    client: claims.client,
  })
    .setProtectedHeader({ alg: "HS256", typ: "at+jwt" })
    .setSubject(claims.sub)
    .setAudience(mcpAudience())
    .setIssuer(appAdres())
    .setJti(claims.jti)
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(secret());
}

export async function verifyAccessToken(token: string): Promise<AccessClaims> {
  const { payload } = await jwtVerify(token, secret(), {
    audience: mcpAudience(), // RFC 8707 audience check on every request
    issuer: appAdres(),
  });
  return {
    sub: String(payload.sub),
    tid: String(payload.tid),
    roles: (payload.roles as string[]) ?? [],
    groups: (payload.groups as string[]) ?? [],
    client: (payload.client as AccessClaims["client"]) ?? "other",
    jti: String(payload.jti),
  };
}
