import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Principal } from "@/lib/acl/authorize";
import { writeAudit } from "@/lib/audit";
import type { ActorClient } from "@/lib/constants";
import type { TenantDb } from "@/lib/db";
import { afdelingen, koers, mensen, processen, systemen } from "@/lib/db/schema";
import { EngineError } from "@/lib/context-engine/notes";
import {
  AfdelingInput,
  Kans,
  Koers,
  MensInput,
  ProcesInput,
  Stap,
  SysteemInput,
  type Frequentie,
} from "./model";

/**
 * Lezen en schrijven van de kaart. Alles loopt via een TenantDb (dus altijd
 * binnen één bedrijf), elke wijziging schrijft een auditregel in dezelfde
 * transactie, en de rol bepaalt wat mag:
 *
 *   admin    alles, ook de koers en gebruikers
 *   member   afdelingen, processen, mensen, systemen en kennis
 *   readonly alleen lezen
 */

export type Wie = { principal: Principal; client: ActorClient; aiModel?: string };

export function magSchrijven(p: Principal, soort: "koers" | "kaart"): boolean {
  if (p.role === "admin") return true;
  if (p.role === "member") return soort === "kaart";
  return false;
}

function eis(p: Principal, soort: "koers" | "kaart") {
  if (!magSchrijven(p, soort)) {
    throw new EngineError(
      "forbidden",
      soort === "koers"
        ? "Alleen een beheerder mag de koers aanpassen."
        : "Je hebt alleen leesrechten. Vraag een beheerder om schrijfrechten.",
    );
  }
}

// ── Lezen ───────────────────────────────────────────────────────────────────

export type MensRij = typeof mensen.$inferSelect;
export type AfdelingRij = typeof afdelingen.$inferSelect;
export type SysteemRij = typeof systemen.$inferSelect;
export type ProcesRij = Omit<typeof processen.$inferSelect, "stappen" | "kansen" | "frequentie"> & {
  stappen: Stap[];
  kansen: Kans[];
  frequentie: Frequentie;
};

export type Kaart = {
  koers: Koers;
  afdelingen: AfdelingRij[];
  processen: ProcesRij[];
  mensen: MensRij[];
  systemen: SysteemRij[];
};

export async function leesKaart(ctx: TenantDb): Promise<Kaart> {
  const t = ctx.tenantId;
  const [k, a, p, m, s] = await Promise.all([
    ctx.db.select().from(koers).where(eq(koers.tenantId, t)).limit(1),
    ctx.db.select().from(afdelingen).where(eq(afdelingen.tenantId, t)).orderBy(afdelingen.volgorde, afdelingen.naam),
    ctx.db.select().from(processen).where(eq(processen.tenantId, t)).orderBy(processen.titel),
    ctx.db.select().from(mensen).where(eq(mensen.tenantId, t)).orderBy(mensen.naam),
    ctx.db.select().from(systemen).where(eq(systemen.tenantId, t)).orderBy(systemen.naam),
  ]);
  return {
    koers: Koers.parse(k[0]?.data ?? {}),
    afdelingen: a,
    processen: p.map((r) => ({
      ...r,
      frequentie: r.frequentie as Frequentie,
      stappen: z.array(Stap).catch([]).parse(r.stappen),
      kansen: z.array(Kans).catch([]).parse(r.kansen),
    })),
    mensen: m,
    systemen: s,
  };
}

// ── Namen ↔ id's ────────────────────────────────────────────────────────────
// De AI van de klant praat in namen ("Mark", "Verkoop"). We zoeken het id op;
// bestaat een persoon nog niet, dan maken we hem aan, zodat een interview niet
// vastloopt op volgorde.

const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

async function mensId(ctx: TenantDb, naamOfId: string | undefined, wie: Wie): Promise<string | null> {
  const v = naamOfId?.trim();
  if (!v) return null;
  if (isUuid(v)) {
    const [r] = await ctx.db.select({ id: mensen.id }).from(mensen).where(and(eq(mensen.tenantId, ctx.tenantId), eq(mensen.id, v)));
    if (!r) throw new EngineError("not_found", `Geen persoon met id ${v}.`);
    return r.id;
  }
  const alle = await ctx.db.select({ id: mensen.id, naam: mensen.naam }).from(mensen).where(eq(mensen.tenantId, ctx.tenantId));
  const hit = alle.find((m) => m.naam.toLowerCase() === v.toLowerCase());
  if (hit) return hit.id;
  const [nieuw] = await ctx.db.insert(mensen).values({ tenantId: ctx.tenantId, naam: v }).returning({ id: mensen.id });
  await writeAudit(ctx, { actorUserId: wie.principal.userId, actorClient: wie.client, aiModel: wie.aiModel, action: "kaart.mens.create", diff: { naam: v, via: "verwijzing" } });
  return nieuw.id;
}

async function afdelingId(ctx: TenantDb, naamOfId: string): Promise<string> {
  const v = naamOfId.trim();
  const alle = await ctx.db.select({ id: afdelingen.id, naam: afdelingen.naam }).from(afdelingen).where(eq(afdelingen.tenantId, ctx.tenantId));
  const hit = alle.find((a) => a.id === v || a.naam.toLowerCase() === v.toLowerCase());
  if (!hit) {
    throw new EngineError("not_found", `Afdeling "${v}" bestaat niet. Bestaande afdelingen: ${alle.map((a) => a.naam).join(", ") || "(nog geen)"}. Maak hem eerst aan met afdeling_opslaan.`);
  }
  return hit.id;
}

/** Zoek een bestaande rij op id, anders op naam: zo is opslaan altijd een upsert. */
async function bestaandId<T extends { id: string; naam: string }>(alle: T[], id?: string, naam?: string): Promise<string | undefined> {
  if (id) {
    if (!alle.some((r) => r.id === id)) throw new EngineError("not_found", `Id ${id} bestaat niet.`);
    return id;
  }
  return alle.find((r) => r.naam.toLowerCase() === naam?.toLowerCase())?.id;
}

// ── Schrijven ───────────────────────────────────────────────────────────────

export async function bewaarKoers(ctx: TenantDb, input: unknown, wie: Wie): Promise<Koers> {
  eis(wie.principal, "koers");
  const data = Koers.parse(input);
  await ctx.tx(async (tx) => {
    await tx.db
      .insert(koers)
      .values({ tenantId: tx.tenantId, data, updatedBy: wie.principal.userId })
      .onConflictDoUpdate({ target: koers.tenantId, set: { data, updatedBy: wie.principal.userId, updatedAt: new Date() } });
    await writeAudit(tx, { actorUserId: wie.principal.userId, actorClient: wie.client, aiModel: wie.aiModel, action: "kaart.koers.update", diff: data });
  });
  return data;
}

export async function bewaarMens(ctx: TenantDb, input: unknown, wie: Wie) {
  eis(wie.principal, "kaart");
  const d = MensInput.parse(input);
  return ctx.tx(async (tx) => {
    const alle = await tx.db.select({ id: mensen.id, naam: mensen.naam }).from(mensen).where(eq(mensen.tenantId, tx.tenantId));
    const id = await bestaandId(alle, d.id, d.naam);
    const waarden = { naam: d.naam, functie: d.functie, email: d.email || null, vaardigheden: d.vaardigheden, updatedAt: new Date() };
    const [rij] = id
      ? await tx.db.update(mensen).set(waarden).where(and(eq(mensen.tenantId, tx.tenantId), eq(mensen.id, id))).returning()
      : await tx.db.insert(mensen).values({ tenantId: tx.tenantId, ...waarden }).returning();
    await writeAudit(tx, { actorUserId: wie.principal.userId, actorClient: wie.client, aiModel: wie.aiModel, action: id ? "kaart.mens.update" : "kaart.mens.create", diff: d });
    return rij;
  });
}

export async function bewaarAfdeling(ctx: TenantDb, input: unknown, wie: Wie) {
  eis(wie.principal, "kaart");
  const d = AfdelingInput.parse(input);
  return ctx.tx(async (tx) => {
    const alle = await tx.db.select({ id: afdelingen.id, naam: afdelingen.naam }).from(afdelingen).where(eq(afdelingen.tenantId, tx.tenantId));
    const id = await bestaandId(alle, d.id, d.naam);
    const waarden = {
      naam: d.naam,
      doel: d.doel,
      ...(d.eigenaar !== undefined ? { eigenaarId: await mensId(tx, d.eigenaar, wie) } : {}),
      updatedAt: new Date(),
    };
    const [rij] = id
      ? await tx.db.update(afdelingen).set(waarden).where(and(eq(afdelingen.tenantId, tx.tenantId), eq(afdelingen.id, id))).returning()
      : await tx.db.insert(afdelingen).values({ tenantId: tx.tenantId, ...waarden }).returning();
    await writeAudit(tx, { actorUserId: wie.principal.userId, actorClient: wie.client, aiModel: wie.aiModel, action: id ? "kaart.afdeling.update" : "kaart.afdeling.create", diff: d });
    return rij;
  });
}

export async function bewaarSysteem(ctx: TenantDb, input: unknown, wie: Wie) {
  eis(wie.principal, "kaart");
  const d = SysteemInput.parse(input);
  return ctx.tx(async (tx) => {
    const alle = await tx.db.select({ id: systemen.id, naam: systemen.naam }).from(systemen).where(eq(systemen.tenantId, tx.tenantId));
    const id = await bestaandId(alle, d.id, d.naam);
    const waarden = {
      naam: d.naam,
      soort: d.soort,
      data: d.data,
      ...(d.eigenaar !== undefined ? { eigenaarId: await mensId(tx, d.eigenaar, wie) } : {}),
      updatedAt: new Date(),
    };
    const [rij] = id
      ? await tx.db.update(systemen).set(waarden).where(and(eq(systemen.tenantId, tx.tenantId), eq(systemen.id, id))).returning()
      : await tx.db.insert(systemen).values({ tenantId: tx.tenantId, ...waarden }).returning();
    await writeAudit(tx, { actorUserId: wie.principal.userId, actorClient: wie.client, aiModel: wie.aiModel, action: id ? "kaart.systeem.update" : "kaart.systeem.create", diff: d });
    return rij;
  });
}

export async function bewaarProces(ctx: TenantDb, input: unknown, wie: Wie) {
  eis(wie.principal, "kaart");
  const d = ProcesInput.parse(input);
  return ctx.tx(async (tx) => {
    const afd = await afdelingId(tx, d.afdeling);
    const alle = (
      await tx.db.select({ id: processen.id, naam: processen.titel, afd: processen.afdelingId }).from(processen).where(eq(processen.tenantId, tx.tenantId))
    ).filter((p) => p.afd === afd || p.id === d.id);
    const id = await bestaandId(alle, d.id, d.titel);
    const kenners: string[] = [];
    for (const k of d.kenners) {
      const mid = await mensId(tx, k, wie);
      if (mid && !kenners.includes(mid)) kenners.push(mid);
    }
    const waarden = {
      afdelingId: afd,
      titel: d.titel,
      aanleiding: d.aanleiding,
      resultaat: d.resultaat,
      frequentie: d.frequentie,
      kenners,
      stappen: d.stappen.filter((s) => s.stap),
      kansen: d.kansen.filter((k) => k.naam),
      toelichting: d.toelichting,
      ...(d.eigenaar !== undefined ? { eigenaarId: await mensId(tx, d.eigenaar, wie) } : {}),
      updatedAt: new Date(),
    };
    const [rij] = id
      ? await tx.db.update(processen).set(waarden).where(and(eq(processen.tenantId, tx.tenantId), eq(processen.id, id))).returning()
      : await tx.db.insert(processen).values({ tenantId: tx.tenantId, ...waarden }).returning();
    await writeAudit(tx, { actorUserId: wie.principal.userId, actorClient: wie.client, aiModel: wie.aiModel, action: id ? "kaart.proces.update" : "kaart.proces.create", diff: d });
    return rij;
  });
}

export const SOORTEN = ["afdeling", "proces", "mens", "systeem"] as const;
export type Soort = (typeof SOORTEN)[number];

export async function verwijder(ctx: TenantDb, soort: Soort, id: string, wie: Wie): Promise<string> {
  eis(wie.principal, "kaart");
  const tabel = { afdeling: afdelingen, proces: processen, mens: mensen, systeem: systemen }[soort];
  return ctx.tx(async (tx) => {
    const [weg] = await tx.db
      .delete(tabel)
      .where(and(eq(tabel.tenantId, tx.tenantId), eq(tabel.id, id)))
      .returning();
    if (!weg) throw new EngineError("not_found", `Geen ${soort} met id ${id}.`);
    const naam = "naam" in weg ? weg.naam : "titel" in weg ? weg.titel : id;
    if (soort === "mens") {
      // Kenners zijn een array zonder foreign key: daar ook weghalen.
      const rijen = await tx.db.select({ id: processen.id, kenners: processen.kenners }).from(processen).where(eq(processen.tenantId, tx.tenantId));
      for (const r of rijen.filter((r) => r.kenners.includes(id))) {
        await tx.db.update(processen).set({ kenners: r.kenners.filter((k) => k !== id) }).where(eq(processen.id, r.id));
      }
    }
    await writeAudit(tx, { actorUserId: wie.principal.userId, actorClient: wie.client, aiModel: wie.aiModel, action: `kaart.${soort}.delete`, diff: { id, naam } });
    return String(naam);
  });
}
