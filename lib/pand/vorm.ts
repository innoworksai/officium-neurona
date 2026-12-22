import { randomBytes } from "node:crypto";
import type { Lampje } from "@/lib/kaart/lampjes";
import type { Kaart } from "@/lib/kaart/repo";
import { Vorm, type LAMPJES } from "./contract";

/**
 * Van de kaart naar een anonieme vorm, plus het "sleutelbosje" dat zegt welk
 * willekeurig id bij welke afdeling hoort. Alleen de vorm gaat naar de
 * pand-dienst; het bosje blijft op deze server en wordt na het verzoek weggegooid.
 *
 * De id's zijn bij elk verzoek nieuw, zodat de pand-dienst twee verzoeken niet
 * aan elkaar kan koppelen.
 */

export type Bosje = Map<string, { naam: string; href: string }>;

const REGEL_NAAR_LAMPJE: Record<string, (typeof LAMPJES)[number] | null> = {
  eigenaarloos: "geen-eigenaar",
  "een-persoon": "een-persoon",
  stoelen: "stoelen",
  handwerk: "handwerk",
  systeem: null, // zit in de kelder als eigenaar: false
};

function nieuweIds(n: number): string[] {
  const ids = new Set<string>();
  while (ids.size < n) {
    const id = randomBytes(4).readUInt32BE(0).toString(36).slice(0, 5).padStart(4, "0");
    if (id !== "koers") ids.add(id);
  }
  return [...ids];
}

export function maakVorm(kaart: Kaart, lampjes: Lampje[]): { vorm: Vorm; bosje: Bosje } {
  const kamers = kaart.afdelingen.slice(0, 24);
  const systemen = kaart.systemen.slice(0, 12);
  const ids = nieuweIds(kamers.length + systemen.length);
  const bosje: Bosje = new Map();

  const vorm: Vorm = {
    versie: 1,
    kamers: kamers.map((a, i) => {
      const id = ids[i];
      bosje.set(id, { naam: a.naam, href: `/afdelingen/${a.id}` });
      const ps = kaart.processen.filter((p) => p.afdelingId === a.id);
      const hier = lampjes.filter((l) => l.afdelingId === a.id);
      const brandend = new Set(hier.map((l) => l.id));
      const mensen = new Set([a.eigenaarId, ...ps.map((p) => p.eigenaarId), ...ps.flatMap((p) => p.kenners)].filter(Boolean));
      return {
        id,
        processen: Math.min(ps.length, 50),
        pionnen: Math.min(mensen.size, 50),
        eigenaar: Boolean(a.eigenaarId),
        lampjes: hier.map((l) => REGEL_NAAR_LAMPJE[l.regel]).filter((l): l is NonNullable<typeof l> => l !== null).slice(0, 20),
        flow: ps.slice(0, 50).map((p) => (brandend.has(p.id) ? "missing" : "ok")),
      };
    }),
    boven: { koers: Boolean(kaart.koers.ambitie), pijlers: Math.min(kaart.koers.pijlers.length, 8) },
    kelder: systemen.map((s, i) => {
      const id = ids[kamers.length + i];
      bosje.set(id, { naam: s.naam, href: "/systemen" });
      return { id, eigenaar: Boolean(s.eigenaarId) };
    }),
  };

  // Laatste vangnet: wat weggaat moet precies aan het contract voldoen.
  return { vorm: Vorm.parse(vorm), bosje };
}
