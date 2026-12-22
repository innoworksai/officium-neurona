import { z } from "zod";

/**
 * Het model van de kaart. Dezelfde schema's valideren invoer uit de webapp én
 * uit de AI van de klant (MCP), zodat er maar één waarheid is over wat mag.
 */

const tekst = (max = 2000) => z.string().trim().max(max);
const lijst = z.array(tekst(500)).max(40).default([]);

export const Score = z.enum(["laag", "midden", "hoog"]);
export const Horizon = z.enum(["nu", "volgend", "later"]);
export const FREQUENTIES = ["dagelijks", "wekelijks", "maandelijks", "kwartaal", "jaarlijks", "soms"] as const;
export const Frequentie = z.enum(FREQUENTIES);
export type Frequentie = z.infer<typeof Frequentie>;

export const Koers = z.object({
  ambitie: tekst(600).default(""),
  horizon_jaar: z.coerce.number().int().min(2000).max(2100).optional(),
  waarom_nu: tekst(1000).default(""),
  /** De afspraken die altijd gelden. */
  afspraken: lijst,
  pijlers: z
    .array(z.object({ titel: tekst(200), eigenaar: tekst(120).default(""), toelichting: tekst(800).default("") }))
    .max(8)
    .default([]),
  horizonten: z.object({ nu: lijst, volgend: lijst, later: lijst }).default({ nu: [], volgend: [], later: [] }),
  opbrengst: lijst,
  mens_aan_het_stuur: lijst,
});
export type Koers = z.infer<typeof Koers>;

export const Stap = z.object({
  stap: tekst(300),
  /** Naam van een persoon of een rol ("binnendienst"). */
  wie: tekst(120).default(""),
  systeem: tekst(120).default(""),
  tijd: tekst(60).default(""),
  /** Handmatig, steeds hetzelfde werk (overtypen, kopiëren, nabellen). */
  handwerk: z.boolean().default(false),
  knelpunt: tekst(500).default(""),
});
export type Stap = z.infer<typeof Stap>;

export const Kans = z.object({
  naam: tekst(200),
  impact: Score.default("midden"),
  haalbaarheid: Score.default("midden"),
  horizon: Horizon.default("nu"),
  effect: tekst(500).default(""),
  /** Raakt een oordeel over mensen, geld of uitleg: een mens beslist. */
  mens: z.boolean().default(false),
});
export type Kans = z.infer<typeof Kans>;

export const AfdelingInput = z.object({
  id: z.string().uuid().optional(),
  naam: tekst(120).min(1),
  doel: tekst(500).default(""),
  /** Naam of id van een persoon uit Mensen. Leeg = geen eigenaar (lampje). */
  eigenaar: tekst(120).optional(),
});

export const MensInput = z.object({
  id: z.string().uuid().optional(),
  naam: tekst(120).min(1),
  functie: tekst(160).default(""),
  email: z.string().email().optional().or(z.literal("")),
  vaardigheden: z.array(tekst(80)).max(30).default([]),
});

export const SysteemInput = z.object({
  id: z.string().uuid().optional(),
  naam: tekst(120).min(1),
  soort: tekst(80).default(""),
  eigenaar: tekst(120).optional(),
  data: tekst(800).default(""),
});

export const ProcesInput = z.object({
  id: z.string().uuid().optional(),
  /** Naam of id van de afdeling. */
  afdeling: tekst(120).min(1),
  titel: tekst(200).min(1),
  aanleiding: tekst(500).default(""),
  resultaat: tekst(500).default(""),
  frequentie: Frequentie.default("soms"),
  eigenaar: tekst(120).optional(),
  /** Namen of id's van mensen die ook weten hoe dit werkt. */
  kenners: z.array(tekst(120)).max(20).default([]),
  stappen: z.array(Stap).max(40).default([]),
  kansen: z.array(Kans).max(20).default([]),
  toelichting: tekst(8000).default(""),
});

/* ── AI-kansen: impact × haalbaarheid (dezelfde afleiding als de AI-audit) ── */

export type Prioriteit = "hoog" | "midden" | "laag";
export function prioriteit(k: Pick<Kans, "impact" | "haalbaarheid">): Prioriteit {
  if (k.impact === "hoog" && k.haalbaarheid !== "laag") return "hoog";
  if (k.impact === "laag" || (k.impact === "midden" && k.haalbaarheid === "laag")) return "laag";
  return "midden";
}

export const HORIZON_LABEL = { nu: "Nu", volgend: "Volgend", later: "Later" } as const;
export const FREQUENTIE_LABEL: Record<Frequentie, string> = {
  dagelijks: "dagelijks",
  wekelijks: "wekelijks",
  maandelijks: "maandelijks",
  kwartaal: "per kwartaal",
  jaarlijks: "jaarlijks",
  soms: "af en toe",
};
