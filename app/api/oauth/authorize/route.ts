import { randomBytes } from "node:crypto";
import { writeAudit } from "@/lib/audit";
import { appUrl, getClient, redirectUriAllowed } from "@/lib/auth/oauth";
import { getSession } from "@/lib/auth/session";
import { forTenant, systemDb } from "@/lib/db";
import { oauthCodes } from "@/lib/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CODE_TTL_MS = 10 * 60_000;

type Params = {
  client_id: string;
  redirect_uri: string;
  response_type: string;
  code_challenge: string;
  code_challenge_method: string;
  state: string;
  scope: string;
};

function read(sp: URLSearchParams): Params {
  return {
    client_id: sp.get("client_id") ?? "",
    redirect_uri: sp.get("redirect_uri") ?? "",
    response_type: sp.get("response_type") ?? "",
    code_challenge: sp.get("code_challenge") ?? "",
    code_challenge_method: sp.get("code_challenge_method") ?? "",
    state: sp.get("state") ?? "",
    scope: sp.get("scope") ?? "context.read context.write",
  };
}

async function validate(p: Params) {
  if (p.response_type !== "code") return "unsupported_response_type";
  if (!p.code_challenge || p.code_challenge_method !== "S256") return "invalid_request"; // PKCE required
  const client = await getClient(p.client_id);
  if (!client) return "unauthorized_client";
  if (!redirectUriAllowed(client, p.redirect_uri)) return "invalid_redirect_uri";
  return client;
}

// GET → show the consent screen (after logging in via the web app).
export async function GET(req: Request) {
  const url = new URL(req.url);
  const p = read(url.searchParams);
  const v = await validate(p);
  if (typeof v === "string") return new Response(`OAuth error: ${v}`, { status: 400 });

  const session = await getSession();
  if (!session) {
    const next = encodeURIComponent(url.pathname + url.search);
    return Response.redirect(`${appUrl()}/login?next=${next}`, 302);
  }

  return new Response(consentHtml(p, v.name, session.tenantSlug), {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

// POST → user approved/denied the consent form; issue an auth code.
export async function POST(req: Request) {
  const form = await req.formData();
  const p = read(new URLSearchParams(Object.fromEntries(form.entries()) as Record<string, string>));
  const decision = form.get("decision");

  const v = await validate(p);
  if (typeof v === "string") return new Response(`OAuth error: ${v}`, { status: 400 });

  const session = await getSession();
  if (!session) return Response.redirect(`${appUrl()}/login`, 302);

  const target = new URL(p.redirect_uri);
  if (decision !== "approve") {
    target.searchParams.set("error", "access_denied");
    if (p.state) target.searchParams.set("state", p.state);
    return doorsturen(target, v.name, false);
  }

  const code = `rc_${randomBytes(24).toString("hex")}`;
  await systemDb.insert(oauthCodes).values({
    code,
    clientId: p.client_id,
    userId: session.user.id,
    tenantId: session.tenantId,
    redirectUri: p.redirect_uri,
    codeChallenge: p.code_challenge,
    scope: p.scope,
    expiresAt: new Date(Date.now() + CODE_TTL_MS),
  });

  const ctx = forTenant(session.tenantId);
  await ctx.tx((tx) =>
    writeAudit(tx, {
      actorUserId: session.user.id,
      actorClient: "web",
      action: "auth.oauth_grant",
      diff: { client: v.name, scope: p.scope },
    }),
  );

  target.searchParams.set("code", code);
  if (p.state) target.searchParams.set("state", p.state);
  return doorsturen(target, v.name, true);
}

/**
 * Terug naar Claude, ChatGPT of Copilot. Bewust geen redirect: onze eigen regel
 * `form-action 'self'` (next.config.ts) laat een formulier niet naar een ander
 * adres gaan, ook niet via een redirect. De browser deed dan zonder melding niets.
 * Een tussenpagina die zelf doorgaat mag wel, en houdt die regel streng.
 */
function doorsturen(naar: URL, clientName: string, gelukt: boolean): Response {
  const url = esc(naar.toString());
  const html = pagina(
    gelukt ? "Gelukt" : "Geannuleerd",
    `<h1>${gelukt ? "Gelukt" : "Geannuleerd"}</h1>
  <p>Je gaat nu terug naar ${esc(clientName)}.</p>
  <div class="row"><a class="approve" href="${url}">Ga verder</a></div>`,
    `<meta http-equiv="refresh" content="0;url=${url}">`,
  );
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

function consentHtml(p: Params, clientName: string, tenantSlug: string) {
  const hidden = (Object.entries(p) as [string, string][])
    .map(([k, val]) => `<input type="hidden" name="${k}" value="${esc(val)}">`)
    .join("");
  return pagina(
    "Toegang geven",
    `<h1>${esc(clientName)} koppelen</h1>
  <p>${esc(clientName)} krijgt toegang tot de kaart en kennisbank van <b>${esc(tenantSlug)}</b>, met precies jouw rechten. Een beheerder kan dit altijd weer intrekken.</p>
  <p>Daarna ga je terug naar <b>${esc(new URL(p.redirect_uri).host || clientName)}</b>.</p>
  <form method="post">${hidden}
    <div class="row">
      <button class="deny" name="decision" value="deny">Annuleren</button>
      <button class="approve" name="decision" value="approve">Toegang geven</button>
    </div>
  </form>`,
  );
}

function pagina(titel: string, inhoud: string, kop = "") {
  return `<!doctype html><html lang="nl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">${kop}
<title>${titel} · Officium Neurona</title>
<style>
  body{font-family:Inter,ui-sans-serif,system-ui,sans-serif;background:#f1f0ec;color:#1d211f;display:grid;place-items:center;min-height:100vh;margin:0}
  .card{background:#fff;border:1px solid #ecedea;border-radius:14px;padding:32px;max-width:420px;width:90%}
  h1{font-size:21px;font-weight:510;margin:0 0 10px;letter-spacing:-.02em} p{color:#575e5a;line-height:1.55}
  .row{display:flex;gap:10px;margin-top:24px}
  button,.row a{flex:1;text-align:center;text-decoration:none;padding:11px;border-radius:8px;font-weight:500;cursor:pointer;font-size:15px}
  .approve{background:#1d211f;color:#fff;border:1px solid #1d211f} .deny{background:#fff;color:#1d211f;border:1px solid #e2e3df}
</style></head><body>
<div class="card">
  ${inhoud}
</div></body></html>`;
}
