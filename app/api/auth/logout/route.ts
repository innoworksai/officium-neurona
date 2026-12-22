import { appUrl } from "@/lib/auth/oauth";
import { destroySession } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  await destroySession();
  return Response.redirect(`${appUrl()}/login`, 302);
}
