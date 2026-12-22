import { getSession } from "@/lib/auth/session";
import { updateNote } from "@/lib/context-engine/notes";
import { forTenant } from "@/lib/db";
import { errorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "unauthenticated" }, { status: 401 });
  try {
    const body = await req.json();
    const res = await updateNote(
      forTenant(s.tenantId),
      s.principal,
      { path: body.path, body: body.body, frontmatter: body.frontmatter, baseHash: body.baseHash },
      "web",
    );
    if (!res.ok) return Response.json({ conflict: true, current: res.current }, { status: 409 });
    return Response.json({ note: res.note });
  } catch (e) {
    return errorResponse(e);
  }
}
