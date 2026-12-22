import type { Kaart } from "./repo";

/**
 * De vijf lampjes. Vaste regels op de kaart, geen AI: wat hier staat kun je
 * nalopen, en een lampje gaat alleen aan als de data het zegt.
 *
 *   1. eigenaarloos   afdeling of proces zonder eigenaar
 *   2. een-persoon    kennis bij één persoon: maar één iemand weet hoe een proces werkt
 *   3. stoelen        iemand op meer dan twee stoelen (eigenaar in meer dan twee afdelingen)
 *   4. systeem        systeem zonder eigenaar
 *   5. handwerk       elke week (of vaker) hetzelfde handwerk
 */

export const REGELS = {
  eigenaarloos: "Afdeling of proces zonder eigenaar",
  "een-persoon": "Kennis bij één persoon",
  stoelen: "Iemand op meer dan twee stoelen",
  systeem: "Systeem zonder eigenaar",
  handwerk: "Elke week hetzelfde handwerk",
} as const;
export type Regel = keyof typeof REGELS;

export type Lampje = {
  regel: Regel;
  titel: string;
  uitleg: string;
  /** Waar het brandt — voor de link en om per afdeling te tellen. */
  soort: "afdeling" | "proces" | "mens" | "systeem";
  id: string;
  afdelingId: string | null;
};

const MAX_STOELEN = 2;

export function lampjes(k: Kaart): Lampje[] {
  const naam = new Map(k.mensen.map((m) => [m.id, m.naam]));
  const afdNaam = new Map(k.afdelingen.map((a) => [a.id, a.naam]));
  const uit: Lampje[] = [];

  // 1 · eigenaarloos
  for (const a of k.afdelingen) {
    if (!a.eigenaarId) {
      uit.push({ regel: "eigenaarloos", soort: "afdeling", id: a.id, afdelingId: a.id, titel: `${a.naam} · geen eigenaar`, uitleg: `Niemand is eigenaar van ${a.naam}. Wie beslist hier, en wie spreek je aan als het misgaat?` });
    }
  }
  for (const p of k.processen) {
    if (!p.eigenaarId) {
      uit.push({ regel: "eigenaarloos", soort: "proces", id: p.id, afdelingId: p.afdelingId, titel: `${p.titel} · geen eigenaar`, uitleg: `Het proces "${p.titel}" (${afdNaam.get(p.afdelingId) ?? "?"}) heeft geen eigenaar.` });
    }
  }

  // 2 · kennis bij één persoon
  for (const p of k.processen) {
    const wie = new Set([...(p.eigenaarId ? [p.eigenaarId] : []), ...p.kenners]);
    if (wie.size === 1) {
      const enige = naam.get([...wie][0]) ?? "één persoon";
      uit.push({ regel: "een-persoon", soort: "proces", id: p.id, afdelingId: p.afdelingId, titel: `${p.titel} · alleen ${enige}`, uitleg: `Alleen ${enige} weet hoe "${p.titel}" werkt. Valt die uit, dan staat het stil.` });
    }
  }

  // 3 · meer dan twee stoelen
  const stoelen = new Map<string, Set<string>>();
  const zit = (mens: string | null, afd: string) => {
    if (!mens) return;
    if (!stoelen.has(mens)) stoelen.set(mens, new Set());
    stoelen.get(mens)!.add(afd);
  };
  for (const a of k.afdelingen) zit(a.eigenaarId, a.id);
  for (const p of k.processen) zit(p.eigenaarId, p.afdelingId);
  for (const [mens, afds] of stoelen) {
    if (afds.size > MAX_STOELEN) {
      const lijst = [...afds].map((a) => afdNaam.get(a)).filter(Boolean).join(", ");
      uit.push({ regel: "stoelen", soort: "mens", id: mens, afdelingId: null, titel: `${naam.get(mens) ?? "Iemand"} · ${afds.size} stoelen`, uitleg: `${naam.get(mens)} is eigenaar in ${afds.size} afdelingen (${lijst}). Dat houdt niemand lang vol.` });
    }
  }

  // 4 · systeem zonder eigenaar
  for (const s of k.systemen) {
    if (!s.eigenaarId) {
      uit.push({ regel: "systeem", soort: "systeem", id: s.id, afdelingId: null, titel: `${s.naam} · geen eigenaar`, uitleg: `Niemand is eigenaar van ${s.naam}. Wie regelt toegang, updates en wat er met de data gebeurt?` });
    }
  }

  // 5 · elke week hetzelfde handwerk
  for (const p of k.processen) {
    if (p.frequentie !== "dagelijks" && p.frequentie !== "wekelijks") continue;
    const hand = p.stappen.filter((s) => s.handwerk);
    if (hand.length > 0) {
      uit.push({ regel: "handwerk", soort: "proces", id: p.id, afdelingId: p.afdelingId, titel: `${p.titel} · ${p.frequentie} handwerk`, uitleg: `${p.frequentie === "dagelijks" ? "Elke dag" : "Elke week"}: ${hand.map((s) => s.stap.charAt(0).toLowerCase() + s.stap.slice(1)).join("; ")}.` });
    }
  }

  return uit;
}
