import { eq } from "drizzle-orm";
import { appUrl } from "@/lib/auth/oauth";
import { verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { systemDb } from "@/lib/db";
import { users } from "@/lib/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const form = await req.formData();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const next = String(form.get("next") ?? "/");

  const [user] = await systemDb.select().from(users).where(eq(users.email, email)).limit(1);
  const fail = () => Response.redirect(`${appUrl()}/login?error=1&next=${encodeURIComponent(next)}`, 302);

  if (!user || !user.passwordHash) return fail();
  if (!(await verifyPassword(password, user.passwordHash))) return fail();

  await createSession(user.id);
  // next must be a local path (open-redirect guard).
  const dest = next.startsWith("/") ? `${appUrl()}${next}` : `${appUrl()}/`;
  return Response.redirect(dest, 302);
}
