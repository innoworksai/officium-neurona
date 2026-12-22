import { describe, expect, it } from "vitest";
import { lampjes } from "@/lib/kaart/lampjes";
import type { Kaart } from "@/lib/kaart/repo";
import { veiligeSvg } from "./dienst";
import { maakVorm } from "./vorm";

const nu = new Date();
const mens = (id: string, naam: string) => ({ id, tenantId: "t", naam, functie: "Planner", email: `${naam.toLowerCase()}@voorbeeldbedrijf.nl`, vaardigheden: ["Gripp"], userId: null, createdAt: nu, updatedAt: nu });
const kaart: Kaart = {
  koers: { ambitie: "In 2028 de beste van Twente", waarom_nu: "", afspraken: ["Geen offerte zonder tweede paar ogen"], pijlers: [{ titel: "Kennis", eigenaar: "Marieke", toelichting: "" }], horizonten: { nu: [], volgend: [], later: [] }, opbrengst: [], mens_aan_het_stuur: [] },
  mensen: [mens("m1", "Sander"), mens("m2", "Mark")],
  afdelingen: [
    { id: "a1", tenantId: "t", naam: "Marketing", doel: "Aanvragen binnenhalen", eigenaarId: null, volgorde: "", createdAt: nu, updatedAt: nu },
    { id: "a2", tenantId: "t", naam: "Planning", doel: "Monteurs inplannen", eigenaarId: "m1", volgorde: "", createdAt: nu, updatedAt: nu },
  ],
  processen: [
    { id: "p1", tenantId: "t", afdelingId: "a2", titel: "Werkbon verwerken", aanleiding: "Klus klaar", resultaat: "Geboekt", frequentie: "dagelijks", eigenaarId: "m1", kenners: [], stappen: [{ stap: "Overtypen in Gripp", wie: "Planner", systeem: "Gripp", tijd: "10 min", handwerk: true, knelpunt: "Twee planners een dag per week" }], kansen: [], toelichting: "geheim", createdAt: nu, updatedAt: nu },
  ],
  systemen: [{ id: "s1", tenantId: "t", naam: "Exact Online", soort: "boekhouding", eigenaarId: null, data: "facturen", createdAt: nu, updatedAt: nu }],
};

describe("de vorm die naar Innoworks gaat", () => {
  it("bevat geen enkele naam, tekst of mailadres van de kaart", () => {
    const { vorm } = maakVorm(kaart, lampjes(kaart));
    const tekst = JSON.stringify(vorm).toLowerCase();
    for (const geheim of ["marketing", "planning", "sander", "mark", "marieke", "werkbon", "gripp", "exact", "voorbeeldbedrijf", "twente", "offerte", "geheim", "a1", "a2", "p1", "s1", "m1"]) {
      expect(tekst).not.toContain(geheim);
    }
  });

  it("geeft elke keer andere nummers", () => {
    const a = maakVorm(kaart, lampjes(kaart)).vorm.kamers.map((k) => k.id);
    const b = maakVorm(kaart, lampjes(kaart)).vorm.kamers.map((k) => k.id);
    expect(a).not.toEqual(b);
  });

  it("het sleutelbosje kent de namen, de vorm niet", () => {
    const { vorm, bosje } = maakVorm(kaart, lampjes(kaart));
    expect(bosje.get(vorm.kamers[0].id)?.naam).toBe("Marketing");
    expect(bosje.get(vorm.kelder[0].id)?.naam).toBe("Exact Online");
  });

  it("neemt de lampjes mee als soort, niet als tekst", () => {
    const { vorm } = maakVorm(kaart, lampjes(kaart));
    expect(vorm.kamers[0].lampjes).toEqual(["geen-eigenaar"]);
    expect(vorm.kamers[1].lampjes.sort()).toEqual(["een-persoon", "handwerk"]);
    expect(vorm.kelder[0].eigenaar).toBe(false);
  });
});

describe("een plaat die terugkomt", () => {
  it("wordt geweigerd als er een script of link in zit", () => {
    expect(veiligeSvg('<svg><polygon points="0,0"/></svg>')).toBe(true);
    expect(veiligeSvg("<svg><script>alert(1)</script></svg>")).toBe(false);
    expect(veiligeSvg('<svg onload="x()"></svg>')).toBe(false);
    expect(veiligeSvg('<svg><a href="https://evil"></a></svg>')).toBe(false);
    expect(veiligeSvg("<div></div>")).toBe(false);
  });
});
