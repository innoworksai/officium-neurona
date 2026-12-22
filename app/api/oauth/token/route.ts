import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { loadPrincipal } from "@/lib/auth/principal";
import { classifyClient, getClient, verifyPkceS256 } from "@/lib/auth/oauth";
import { signAccessToken } from "@/lib/auth/jwt";
import { systemDb } from "@/lib/db";
import { oauthCodes, oauthTokens } from "@/lib/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Authorization" };
const TTL = 3600;

function oauthError(error: string, status = 400) {
  return Response.json({ error }, { status, headers: CORS });
}

async function readParams(req: Request): Promise<Record<string, string>> {
  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("application/json")) return (await req.json()) as Record<string, string>;
  const form = await req.formData();
  return Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)]));
}

export async function POST(req: Request) {
  const p = await readParams(req);

  if (p.grant_type === "authorization_code") {
    const [code] = await systemDb
      .select()
      .from(oauthCodes)
      .where(and(eq(oauthCodes.code, p.code ?? ""), gt(oauthCodes.expiresAt, new Date())))
      .limit(1);
    if (!code) return oauthError("invalid_grant");
    if (code.clientId !== p.client_id) return oauthError("invalid_client");
    if (code.redirectUri !== p.redirect_uri) return oauthError("invalid_grant");
    if (!code.codeChallenge || !p.code_verifier || !verifyPkceS256(p.code_verifier, code.codeChallenge))
      return oauthError("invalid_grant");

    // One-time use: consume the code immediately.
    await systemDb.delete(oauthCodes).where(eq(oauthCodes.code, code.code));

    const principal = await loadPrincipal(code.userId, code.tenantId);
    if (!principal) return oauthError("invalid_grant");

    const client = await getClient(code.clientId);
    const clientKind = classifyClient(client?.name ?? "");
    return issueTokens({
      userId: code.userId,
      tenantId: code.tenantId,
      clientId: code.clientId,
      clientKind,
      role: principal.role,
      groups: principal.groups,
      scope: code.scope,
      withRefresh: true,
    });
  }

  if (p.grant_type === "refresh_token") {
    const [tok] = await systemDb
      .select()
      .from(oauthTokens)
      .where(eq(oauthTokens.refreshToken, p.refresh_token ?? ""))
      .limit(1);
    if (!tok) return oauthError("invalid_grant");
    const principal = await loadPrincipal(tok.userId, tok.tenantId);
    if (!principal) return oauthError("invalid_grant");
    return issueTokens({
      userId: tok.userId,
      tenantId: tok.tenantId,
      clientId: tok.clientId,
      clientKind: tok.client as "chatgpt" | "claude" | "other",
      role: principal.role,
      groups: principal.groups,
      scope: tok.scope,
      withRefresh: false,
      reuseRefresh: tok.refreshToken ?? undefined,
      rotateJti: tok.id,
    });
  }

  return oauthError("unsupported_grant_type");
}

async function issueTokens(o: {
  userId: string;
  tenantId: string;
  clientId: string;
  clientKind: "chatgpt" | "claude" | "other";
  role: string;
  groups: string[];
  scope: string;
  withRefresh: boolean;
  reuseRefresh?: string;
  rotateJti?: string;
}) {
  const jti = randomUUID();
  const access = await signAccessToken(
    { sub: o.userId, tid: o.tenantId, roles: [o.role], groups: o.groups, client: o.clientKind, jti },
    TTL,
  );
  const expiresAt = new Date(Date.now() + TTL * 1000);
  const refresh = o.withRefresh ? `rr_${randomBytes(32).toString("hex")}` : o.reuseRefresh;

  if (o.withRefresh) {
    await systemDb.insert(oauthTokens).values({
      jti,
      refreshToken: refresh,
      clientId: o.clientId,
      userId: o.userId,
      tenantId: o.tenantId,
      client: o.clientKind,
      scope: o.scope,
      expiresAt,
      lastUsedAt: new Date(),
    });
  } else if (o.rotateJti) {
    await systemDb
      .update(oauthTokens)
      .set({ jti, expiresAt, lastUsedAt: new Date() })
      .where(eq(oauthTokens.id, o.rotateJti));
  }

  return Response.json(
    {
      access_token: access,
      token_type: "Bearer",
      expires_in: TTL,
      ...(refresh ? { refresh_token: refresh } : {}),
      scope: o.scope,
    },
    { headers: CORS },
  );
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: { ...CORS, "Access-Control-Allow-Methods": "POST, OPTIONS" } });
}
