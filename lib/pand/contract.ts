import { z } from "zod";

/**
 * Het contract met de pand-dienst van Innoworks (kopie van pand-dienst/src/contract.ts). Dit deel is
 * openbaar: de klant moet kunnen nalezen wat er weggaat. Er zit bewust geen
 * enkel tekstveld in waar een naam in kan: alleen getallen, ja/nee, vaste
 * waarden en korte willekeurige id's.
 */

export const LAMPJES = ["geen-eigenaar", "een-persoon", "stoelen", "handwerk"] as const;

const id = z.string().regex(/^[a-z0-9]{2,8}$/, "id: 2-8 kleine letters of cijfers");

export const Vorm = z
  .object({
    versie: z.literal(1),
    kamers: z
      .array(
        z
          .object({
            id,
            processen: z.number().int().min(0).max(50),
            pionnen: z.number().int().min(0).max(50),
            eigenaar: z.boolean(),
            lampjes: z.array(z.enum(LAMPJES)).max(20),
            /** Per proces: loopt (ok) of brandt (missing). */
            flow: z.array(z.enum(["ok", "missing"])).max(50),
          })
          .strict(),
      )
      .max(24),
    boven: z.object({ koers: z.boolean(), pijlers: z.number().int().min(0).max(8) }).strict(),
    kelder: z.array(z.object({ id, eigenaar: z.boolean() }).strict()).max(12),
  })
  .strict();
export type Vorm = z.infer<typeof Vorm>;

export type Toon = "ok" | "stalled" | "empty";

/** Een plek waar de app van de klant een naam neerzet. */
export type Plek = {
  id: string; // het id uit de vorm, of "koers"
  soort: "kamer" | "koers" | "kelder";
  links: number; // procent van de breedte
  boven: number; // procent van de hoogte
  toon: Toon;
  status: string; // "Geen eigenaar", "2 processen", … (nooit een naam)
  flow: ("ok" | "missing" | "empty")[];
  fill: number; // 0..1, de vulring
};

export type Antwoord = {
  versie: 1;
  niveau: "gratis" | "betaald";
  svg: string;
  breedte: number;
  hoogte: number;
  plekken: Plek[];
  gloed: string | null;
};
