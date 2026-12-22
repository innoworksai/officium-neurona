import { appUrl } from "@/lib/auth/oauth";
import { hashPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { createNote } from "@/lib/context-engine/notes";
import { forTenant, systemDb } from "@/lib/db";
import { memberships, mensen, tenants, users } from "@/lib/db/schema";
import { timingSafeEqual } from "node:crypto";
import { count, sql } from "drizzle-orm";
import { isNieuw } from "@/lib/neurona/setup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const slug = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "bedrijf";

/** Eenmalig: maakt het bedrijf, de eerste beheerder en de start van de kennisbank. */
export async function POST(req: Request) {
  const terug = (fout: string) => Response.redirect(`${appUrl()}/setup?fout=${encodeURIComponent(fout)}`, 303);
  if (!(await isNieuw())) return Response.redirect(`${appUrl()}/`, 303);

  const f = await req.formData();
  const bedrijf = String(f.get("bedrijf") ?? "").trim().slice(0, 120);
  const naam = String(f.get("naam") ?? "").trim().slice(0, 120);
  const email = String(f.get("email") ?? "").trim().toLowerCase();
  const wachtwoord = String(f.get("wachtwoord") ?? "");
  if (!bedrijf || !naam || !email.includes("@")) return terug("Vul alle velden in.");
  if (wachtwoord.length < 10) return terug("Kies een wachtwoord van minstens 10 tekens.");

  // In de cloud staat de app publiek: met NEURONA_SETUPCODE kan alleen wie de
  // code heeft (uit het inrichtscript) de eerste beheerder worden.
  const verwacht = process.env.NEURONA_SETUPCODE;
  if (verwacht) {
    const gegeven = Buffer.from(String(f.get("setupcode") ?? "").trim());
    const goed = Buffer.from(verwacht);
    if (gegeven.length !== goed.length || !timingSafeEqual(gegeven, goed)) return terug("De setup-code klopt niet.");
  }

  const userId = await systemDb.transaction(async (tx) => {
    // Twee setups tegelijk mogen nooit twee beheerders opleveren.
    await tx.execute(sql`lock table users in exclusive mode`);
    const [{ n }] = await tx.select({ n: count() }).from(users);
    if (Number(n) > 0) return null;
    const [t] = await tx.insert(tenants).values({ slug: slug(bedrijf), name: bedrijf }).returning();
    const [u] = await tx.insert(users).values({ email, name: naam, passwordHash: await hashPassword(wachtwoord) }).returning();
    await tx.insert(memberships).values({ tenantId: t.id, userId: u.id, role: "admin" });
    await tx.insert(mensen).values({ tenantId: t.id, naam, userId: u.id, email });
    return { tenantId: t.id, userId: u.id };
  });

  if (!userId) return Response.redirect(`${appUrl()}/`, 303);

  await createNote(
    forTenant(userId.tenantId),
    { userId: userId.userId, tenantId: userId.tenantId, role: "admin", groups: [] },
    {
      path: "tenant/index.md",
      frontmatter: { name: bedrijf, description: "Startpunt van de kennisbank" },
      body: `# ${bedrijf}\n\nDe kennisbank: werkwijzen, afspraken en uitleg die niet in de kaart passen.\n\n- \`bedrijf/algemeen/\` — voor iedereen\n`,
    },
    "web",
  );

  await createSession(userId.userId);
  return Response.redirect(`${appUrl()}/koppelen?welkom=1`, 303);
}
