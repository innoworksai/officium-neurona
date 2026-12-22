import { EngineError } from "@/lib/context-engine/notes";
import { PathError } from "@/lib/context-engine/paths";

const STATUS: Record<string, number> = {
  not_found: 404,
  forbidden: 403,
  exists: 409,
  too_large: 413,
  folder_full: 409,
  invalid: 400,
};

/** Map engine/validation errors to HTTP responses; hide everything else. */
export function errorResponse(e: unknown): Response {
  if (e instanceof EngineError) return Response.json({ error: e.message, code: e.code }, { status: STATUS[e.code] ?? 400 });
  if (e instanceof PathError) return Response.json({ error: e.message, code: "invalid" }, { status: 400 });
  console.error("[api] unexpected", e);
  return Response.json({ error: "Internal error" }, { status: 500 });
}
