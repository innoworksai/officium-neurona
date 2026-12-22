import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { systemDb } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import type { Antwoord, Vorm } from "./contract";

/**
 * Praten met de tekenaar: het gesloten programma van Innoworks dat naast deze
 * app draait, in het eigen netwerk van de klant. Er gaat niets naar Innoworks.
 *
 *   PAND_URL   adres van de tekenaar (docker compose: http://pand:4100)
 *
 * De licentie staat per bedrijf in tenants.settings.pand en gaat bij elk
 * verzoek mee. De tekenaar controleert hem zelf, zonder internet.
 */

export const PAND_URL = (process.env.PAND_URL ?? "http://pand:4100").replace(/\/+$/, "");
export const LICENTIE_AANVRAGEN_URL = process.env.NEURONA_LICENTIE_URL ?? "https://officiums.com";

export type PandInstelling = { licentie?: string; sinds?: string };

export async function leesInstelling(tenantId: string): Promise<PandInstelling> {
  const [t] = await systemDb.select({ settings: tenants.settings }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  const s = (t?.settings ?? {}) as { pand?: PandInstelling };
  return s.pand ?? {};
}

export async function bewaarInstelling(tenantId: string, pand: PandInstelling | null): Promise<void> {
  const [t] = await systemDb.select({ settings: tenants.settings }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  const settings = { ...((t?.settings ?? {}) as Record<string, unknown>) };
  if (pand) settings.pand = pand;
  else delete settings.pand;
  await systemDb.update(tenants).set({ settings }).where(eq(tenants.id, tenantId));
}

const AntwoordSchema = z.object({
  versie: z.literal(1),
  niveau: z.enum(["gratis", "betaald"]),
  svg: z.string().max(400_000),
  breedte: z.number().positive(),
  hoogte: z.number().positive(),
  plekken: z
    .array(
      z.object({
        id: z.string().max(12),
        soort: z.enum(["kamer", "koers", "kelder"]),
        links: z.number().min(0).max(100),
        boven: z.number().min(0).max(100),
        toon: z.enum(["ok", "stalled", "empty"]),
        status: z.string().max(60),
        flow: z.array(z.enum(["ok", "missing", "empty"])).max(60),
        fill: z.number().min(0).max(1),
      }),
    )
    .max(60),
  gloed: z.string().nullable(),
});

/** De plaat komt uit een gesloten programma: we zetten hem pas in de pagina als er alleen tekenwerk in zit. */
export function veiligeSvg(svg: string): boolean {
  if (!svg.startsWith("<svg")) return false;
  return !/<script|<foreignObject|<iframe|<image|\son[a-z]+=|javascript:|href=|<a[\s>]|<style|@import/i.test(svg);
}

export type Reden = "geen-licentie" | "licentie-ongeldig" | "licentie-verlopen" | "geen-tekenaar" | "ongeldig";
export type PandUitkomst = { ok: true; antwoord: Antwoord } | { ok: false; reden: Reden };

export type LicentieStatus =
  | { bereikbaar: false }
  | { bereikbaar: true; geldig: boolean; reden?: "geen" | "ongeldig" | "verlopen"; nr?: string; voor?: string; niveau?: "gratis" | "betaald"; tot?: string };

export async function haalPand(vorm: Vorm, licentie: string | undefined): Promise<PandUitkomst> {
  if (!licentie) return { ok: false, reden: "geen-licentie" };
  let res: Response;
  try {
    res = await fetch(`${PAND_URL}/v1/pand`, {
      method: "POST",
      headers: { "x-neurona-licentie": licentie, "content-type": "application/json" },
      body: JSON.stringify(vorm),
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
  } catch {
    return { ok: false, reden: "geen-tekenaar" };
  }
  if (res.status === 402) {
    const d = (await res.json().catch(() => ({}))) as { reden?: string };
    return { ok: false, reden: d.reden === "verlopen" ? "licentie-verlopen" : "licentie-ongeldig" };
  }
  if (!res.ok) return { ok: false, reden: "geen-tekenaar" };
  try {
    const antwoord = AntwoordSchema.parse(await res.json()) as Antwoord;
    if (!veiligeSvg(antwoord.svg)) return { ok: false, reden: "ongeldig" };
    return { ok: true, antwoord };
  } catch {
    return { ok: false, reden: "ongeldig" };
  }
}

export async function licentieStatus(licentie: string | undefined): Promise<LicentieStatus> {
  try {
    const res = await fetch(`${PAND_URL}/v1/licentie`, {
      headers: licentie ? { "x-neurona-licentie": licentie } : {},
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!res.ok) return { bereikbaar: false };
    return { bereikbaar: true, ...((await res.json()) as Omit<Extract<LicentieStatus, { bereikbaar: true }>, "bereikbaar">) };
  } catch {
    return { bereikbaar: false };
  }
}
