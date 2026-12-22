import { redirect } from "next/navigation";
import { getSession, type SessionContext } from "@/lib/auth/session";
import { forTenant, type TenantDb } from "@/lib/db";
import { isNieuw } from "./setup";

/** Voor elke pagina in de app: ingelogd, anders naar setup of login. */
export async function vereisSessie(terug = "/"): Promise<SessionContext & { ctx: TenantDb }> {
  const s = await getSession();
  if (!s) {
    if (await isNieuw()) redirect("/setup");
    redirect(`/login?next=${encodeURIComponent(terug)}`);
  }
  return { ...s, ctx: forTenant(s.tenantId) };
}
