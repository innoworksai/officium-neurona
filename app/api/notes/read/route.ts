import { getSession } from "@/lib/auth/session";
import { readNote } from "@/lib/context-engine/notes";
import { forTenant } from "@/lib/db";
import { errorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "unauthenticated" }, { status: 401 });
  const path = new URL(req.url).searchParams.get("path");
  if (!path) return Response.json({ error: "path required" }, { status: 400 });
  try {
    const note = await readNote(forTenant(s.tenantId), s.principal, path);
    if (!note) return Response.json({ error: "not_found" }, { status: 404 });
    return Response.json({ note });
  } catch (e) {
    return errorResponse(e);
  }
}
