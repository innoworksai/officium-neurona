import { getSession } from "@/lib/auth/session";
import { searchNotes, type SearchMode } from "@/lib/context-engine/search";
import { forTenant } from "@/lib/db";
import { errorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "unauthenticated" }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const q = sp.get("q") ?? "";
  const mode = (sp.get("mode") as SearchMode) ?? "keyword";
  const folder = sp.get("folder") ?? undefined;
  if (!q.trim()) return Response.json({ hits: [] });
  try {
    const hits = await searchNotes(forTenant(s.tenantId), s.principal, q, mode, folder);
    return Response.json({ hits });
  } catch (e) {
    return errorResponse(e);
  }
}
