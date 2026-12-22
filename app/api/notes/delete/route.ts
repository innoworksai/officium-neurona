import { getSession } from "@/lib/auth/session";
import { deleteNote } from "@/lib/context-engine/notes";
import { forTenant } from "@/lib/db";
import { errorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "unauthenticated" }, { status: 401 });
  try {
    const { path } = await req.json();
    await deleteNote(forTenant(s.tenantId), s.principal, path, "web");
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
