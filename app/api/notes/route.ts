import { getSession } from "@/lib/auth/session";
import { createNote, listFiles } from "@/lib/context-engine/notes";
import { forTenant } from "@/lib/db";
import { errorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "unauthenticated" }, { status: 401 });
  const folder = new URL(req.url).searchParams.get("folder") ?? undefined;
  try {
    const files = await listFiles(forTenant(s.tenantId), s.principal, folder);
    return Response.json({ files });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "unauthenticated" }, { status: 401 });
  try {
    const body = await req.json();
    const note = await createNote(
      forTenant(s.tenantId),
      s.principal,
      { path: body.path, frontmatter: body.frontmatter, body: body.body ?? "" },
      "web",
    );
    return Response.json({ note });
  } catch (e) {
    return errorResponse(e);
  }
}
