import { describe, expect, it } from "vitest";
import { lampjes } from "./lampjes";
import type { Kaart } from "./repo";

const nu = new Date();
const mens = (id: string, naam: string) => ({ id, tenantId: "t", naam, functie: "", email: null, vaardigheden: [], userId: null, createdAt: nu, updatedAt: nu });
const afd = (id: string, naam: string, eigenaarId: string | null) => ({ id, tenantId: "t", naam, doel: "", eigenaarId, volgorde: "", createdAt: nu, updatedAt: nu });
const proces = (id: string, afdelingId: string, eigenaarId: string | null, extra: Partial<Kaart["processen"][number]> = {}) => ({
  id, tenantId: "t", afdelingId, titel: id, aanleiding: "", resultaat: "", frequentie: "soms" as const, eigenaarId,
  kenners: [] as string[], stappen: [], kansen: [], toelichting: "", createdAt: nu, updatedAt: nu, ...extra,
});
const leeg = (): Kaart => ({ koers: { ambitie: "", waarom_nu: "", afspraken: [], pijlers: [], horizonten: { nu: [], volgend: [], later: [] }, opbrengst: [], mens_aan_het_stuur: [] }, afdelingen: [], processen: [], mensen: [], systemen: [] });

describe("lampjes", () => {
  it("lege kaart: niets aan", () => expect(lampjes(leeg())).toEqual([]));

  it("afdeling en proces zonder eigenaar", () => {
    const k = leeg();
    k.afdelingen = [afd("a", "Marketing", null)];
    k.processen = [proces("p", "a", null)];
    expect(lampjes(k).map((l) => l.regel)).toEqual(["eigenaarloos", "eigenaarloos"]);
  });

  it("kennis bij één persoon, maar niet als een tweede het ook weet", () => {
    const k = leeg();
    k.mensen = [mens("m1", "Sander"), mens("m2", "Femke")];
    k.afdelingen = [afd("a", "Planning", "m1")];
    k.processen = [proces("p", "a", "m1")];
    expect(lampjes(k).map((l) => l.regel)).toEqual(["een-persoon"]);
    k.processen = [proces("p", "a", "m1", { kenners: ["m2"] })];
    expect(lampjes(k)).toEqual([]);
  });

  it("meer dan twee stoelen", () => {
    const k = leeg();
    k.mensen = [mens("j", "Mark"), mens("x", "X")];
    k.afdelingen = [afd("a", "A", "j"), afd("b", "B", "j")];
    expect(lampjes(k).some((l) => l.regel === "stoelen")).toBe(false);
    k.afdelingen.push(afd("c", "C", "j"));
    expect(lampjes(k).filter((l) => l.regel === "stoelen")).toHaveLength(1);
  });

  it("systeem zonder eigenaar", () => {
    const k = leeg();
    k.systemen = [{ id: "s", tenantId: "t", naam: "Exact", soort: "", eigenaarId: null, data: "", createdAt: nu, updatedAt: nu }];
    expect(lampjes(k).map((l) => l.regel)).toEqual(["systeem"]);
  });

  it("handwerk telt alleen bij dagelijks of wekelijks", () => {
    const k = leeg();
    k.mensen = [mens("m1", "A"), mens("m2", "B")];
    k.afdelingen = [afd("a", "A", "m1")];
    const stap = { stap: "Overtypen", wie: "", systeem: "", tijd: "", handwerk: true, knelpunt: "" };
    k.processen = [proces("p", "a", "m1", { kenners: ["m2"], frequentie: "maandelijks", stappen: [stap] })];
    expect(lampjes(k)).toEqual([]);
    k.processen = [proces("p", "a", "m1", { kenners: ["m2"], frequentie: "wekelijks", stappen: [stap] })];
    expect(lampjes(k).map((l) => l.regel)).toEqual(["handwerk"]);
  });
});
