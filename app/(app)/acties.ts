"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { hashPassword } from "@/lib/auth/password";
import { getSession } from "@/lib/auth/session";
import { ROLES } from "@/lib/constants";
import { EngineError } from "@/lib/context-engine/notes";
import { forTenant, systemDb } from "@/lib/db";
import { memberships, mensen, users } from "@/lib/db/schema";
import * as repo from "@/lib/kaart/repo";
import * as pand from "@/lib/pand/dienst";

/**
 * De schrijfacties van de webapp. Ze gebruiken dezelfde repo-functies als de
 * MCP-tools: wat je in de app kunt, kan de AI ook, met dezelfde rechten.
 */

async function wie() {
  const s = await getSession();
  if (!s) throw new Error("Niet ingelogd");
  return { s, ctx: forTenant(s.tenantId), wie: { principal: s.principal, client: "web" as const } };
}

export type Uitkomst = { ok: true; id?: string } | { ok: false; fout: string };

function fout(e: unknown): Uitkomst {
  if (e instanceof EngineError) return { ok: false, fout: e.message };
  if (e instanceof z.ZodError) return { ok: false, fout: "Niet alle velden kloppen: " + e.issues.map((i) => i.path.join(".") || i.message).join(", ") };
  console.error(e);
  return { ok: false, fout: "Opslaan mislukt." };
}

export async function koersOpslaan(data: unknown): Promise<Uitkomst> {
  try {
    const { ctx, wie: w } = await wie();
    await repo.bewaarKoers(ctx, data, w);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return fout(e);
  }
}

export async function procesOpslaan(data: unknown): Promise<Uitkomst> {
  try {
    const { ctx, wie: w } = await wie();
    const r = await repo.bewaarProces(ctx, data, w);
    revalidatePath("/", "layout");
    return { ok: true, id: r.id };
  } catch (e) {
    return fout(e);
  }
}

/** Formulier-acties voor afdeling, mens en systeem (één regel invoer). */
export async function formOpslaan(soort: "afdeling" | "mens" | "systeem", _prev: Uitkomst | null, form: FormData): Promise<Uitkomst> {
  try {
    const { ctx, wie: w } = await wie();
    const v = (k: string) => {
      const x = form.get(k);
      return x === null ? undefined : String(x);
    };
    if (soort === "afdeling") await repo.bewaarAfdeling(ctx, { id: v("id") || undefined, naam: v("naam"), doel: v("doel") ?? "", eigenaar: v("eigenaar") }, w);
    if (soort === "mens")
      await repo.bewaarMens(ctx, { id: v("id") || undefined, naam: v("naam"), functie: v("functie") ?? "", email: v("email") ?? "", vaardigheden: (v("vaardigheden") ?? "").split(",").map((x) => x.trim()).filter(Boolean) }, w);
    if (soort === "systeem") await repo.bewaarSysteem(ctx, { id: v("id") || undefined, naam: v("naam"), soort: v("soort") ?? "", data: v("data") ?? "", eigenaar: v("eigenaar") }, w);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return fout(e);
  }
}

export async function verwijderen(soort: repo.Soort, id: string, naar: string) {
  const { ctx, wie: w } = await wie();
  await repo.verwijder(ctx, soort, id, w);
  revalidatePath("/", "layout");
  redirect(naar);
}

/* ── Gebruikers en rollen (alleen beheerders) ───────────────────────────── */

async function beheerder() {
  const r = await wie();
  if (r.s.principal.role !== "admin") throw new EngineError("forbidden", "Alleen beheerders.");
  return r;
}

const Uitnodiging = z.object({
  naam: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email(),
  rol: z.enum(ROLES),
  wachtwoord: z.string().min(10, "wachtwoord minstens 10 tekens"),
});

export async function gebruikerToevoegen(_prev: Uitkomst | null, form: FormData): Promise<Uitkomst> {
  try {
    const { s, ctx } = await beheerder();
    const d = Uitnodiging.parse(Object.fromEntries(form));
    await systemDb.transaction(async (tx) => {
      let [u] = await tx.select().from(users).where(eq(users.email, d.email)).limit(1);
      if (!u) [u] = await tx.insert(users).values({ email: d.email, name: d.naam, passwordHash: await hashPassword(d.wachtwoord) }).returning();
      await tx.insert(memberships).values({ tenantId: s.tenantId, userId: u.id, role: d.rol }).onConflictDoUpdate({ target: [memberships.tenantId, memberships.userId], set: { role: d.rol } });
      const [m] = await tx.select({ id: mensen.id }).from(mensen).where(and(eq(mensen.tenantId, s.tenantId), eq(mensen.naam, d.naam))).limit(1);
      if (m) await tx.update(mensen).set({ userId: u.id, email: d.email }).where(eq(mensen.id, m.id));
      else await tx.insert(mensen).values({ tenantId: s.tenantId, naam: d.naam, email: d.email, userId: u.id });
    });
    await writeAudit(ctx, { actorUserId: s.user.id, actorClient: "web", action: "member.invite", diff: { email: d.email, rol: d.rol } });
    revalidatePath("/beheer");
    return { ok: true };
  } catch (e) {
    return fout(e);
  }
}

export async function rolWijzigen(userId: string, rol: string) {
  const { s, ctx } = await beheerder();
  const r = z.enum(ROLES).parse(rol);
  if (userId === s.user.id && r !== "admin") throw new EngineError("forbidden", "Je kunt je eigen beheerdersrol niet weghalen.");
  await systemDb.update(memberships).set({ role: r }).where(and(eq(memberships.tenantId, s.tenantId), eq(memberships.userId, userId)));
  await writeAudit(ctx, { actorUserId: s.user.id, actorClient: "web", action: "member.update", diff: { userId, rol: r } });
  revalidatePath("/beheer");
}

export async function gebruikerVerwijderen(userId: string) {
  const { s, ctx } = await beheerder();
  if (userId === s.user.id) throw new EngineError("forbidden", "Je kunt jezelf niet verwijderen.");
  await systemDb.delete(memberships).where(and(eq(memberships.tenantId, s.tenantId), eq(memberships.userId, userId)));
  await writeAudit(ctx, { actorUserId: s.user.id, actorClient: "web", action: "member.remove", diff: { userId } });
  revalidatePath("/beheer");
}

/* ── Het huisje (pand-dienst van Innoworks) ─────────────────────────────── */

export async function huisjeLicentie(_prev: Uitkomst | null, form: FormData): Promise<Uitkomst> {
  try {
    const { s, ctx } = await beheerder();
    const licentie = String(form.get("licentie") ?? "").replace(/\s+/g, "");
    if (!/^NEU1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(licentie)) return { ok: false, fout: "Dit lijkt geen licentie van Innoworks (begint met NEU1.)." };
    const status = await pand.licentieStatus(licentie);
    if (status.bereikbaar && !status.geldig) {
      return { ok: false, fout: status.reden === "verlopen" ? `Deze licentie is verlopen (geldig tot ${status.tot}).` : "Deze licentie is niet geldig." };
    }
    await pand.bewaarInstelling(s.tenantId, { licentie, sinds: new Date().toISOString().slice(0, 10) });
    await writeAudit(ctx, { actorUserId: s.user.id, actorClient: "web", action: "kaart.huisje.licentie", diff: status.bereikbaar && status.geldig ? { nr: status.nr, niveau: status.niveau, tot: status.tot } : { gecontroleerd: false } });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return fout(e);
  }
}

export async function huisjeUit() {
  const { s, ctx } = await beheerder();
  await pand.bewaarInstelling(s.tenantId, null);
  await writeAudit(ctx, { actorUserId: s.user.id, actorClient: "web", action: "kaart.huisje.uit" });
  revalidatePath("/", "layout");
}
