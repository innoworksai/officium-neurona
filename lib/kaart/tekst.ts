import { FREQUENTIE_LABEL } from "./model";
import { lampjes, REGELS } from "./lampjes";
import type { Kaart, ProcesRij } from "./repo";

/** De kaart als leesbare tekst voor een taalmodel: compact, met id's erbij. */

export function stand(k: Kaart): string {
  const l = lampjes(k);
  return [
    `- Koers: ${k.koers.ambitie ? "ingevuld" : "nog leeg"}`,
    `- Afdelingen: ${k.afdelingen.length}${k.afdelingen.length ? ` (${k.afdelingen.map((a) => a.naam).join(", ")})` : ""}`,
    `- Processen: ${k.processen.length}`,
    `- Mensen: ${k.mensen.length}`,
    `- Systemen: ${k.systemen.length}`,
    `- Lampjes aan: ${l.length}`,
  ].join("\n");
}

export function procesTekst(p: ProcesRij, k: Kaart): string {
  const naam = new Map(k.mensen.map((m) => [m.id, m.naam]));
  const afd = k.afdelingen.find((a) => a.id === p.afdelingId)?.naam ?? "?";
  const r = [
    `## Proces: ${p.titel}  (id ${p.id})`,
    `Afdeling: ${afd} · eigenaar: ${p.eigenaarId ? naam.get(p.eigenaarId) : "GEEN"} · ${FREQUENTIE_LABEL[p.frequentie]}`,
    p.kenners.length ? `Weten ook hoe het werkt: ${p.kenners.map((id) => naam.get(id) ?? id).join(", ")}` : "",
    p.aanleiding && `Aanleiding: ${p.aanleiding}`,
    p.resultaat && `Resultaat: ${p.resultaat}`,
    ...p.stappen.map(
      (s, i) =>
        `${i + 1}. ${s.stap}${s.wie ? ` — ${s.wie}` : ""}${s.systeem ? ` in ${s.systeem}` : ""}${s.tijd ? ` (${s.tijd})` : ""}${s.handwerk ? " [handwerk]" : ""}${s.knelpunt ? `\n   knelpunt: ${s.knelpunt}` : ""}`,
    ),
    ...p.kansen.map((c) => `AI-kans: ${c.naam} — impact ${c.impact}, haalbaarheid ${c.haalbaarheid}, ${c.horizon}${c.mens ? ", mens beslist" : ""}. ${c.effect}`),
    p.toelichting,
  ];
  return r.filter(Boolean).join("\n");
}

export function kaartTekst(k: Kaart, bedrijf: string): string {
  const naam = new Map(k.mensen.map((m) => [m.id, m.naam]));
  const n = (id: string | null) => (id ? (naam.get(id) ?? "?") : "GEEN");
  const kz = k.koers;
  const delen: string[] = [`# Kaart van ${bedrijf}`];

  delen.push(
    "## Koers",
    kz.ambitie ? `Ambitie${kz.horizon_jaar ? ` (${kz.horizon_jaar})` : ""}: ${kz.ambitie}` : "(nog leeg)",
    kz.waarom_nu && `Waarom nu: ${kz.waarom_nu}`,
    ...kz.afspraken.map((x) => `Afspraak: ${x}`),
    ...kz.pijlers.map((p) => `Pijler: ${p.titel}${p.eigenaar ? ` (${p.eigenaar})` : ""} — ${p.toelichting}`),
    ...(["nu", "volgend", "later"] as const).flatMap((h) => kz.horizonten[h].map((x) => `Horizon ${h}: ${x}`)),
    ...kz.opbrengst.map((x) => `Moet opleveren: ${x}`),
    ...kz.mens_aan_het_stuur.map((x) => `Mens aan het stuur: ${x}`),
  );

  delen.push("## Afdelingen");
  for (const a of k.afdelingen) {
    const ps = k.processen.filter((p) => p.afdelingId === a.id);
    delen.push(`- ${a.naam} (id ${a.id}) · eigenaar ${n(a.eigenaarId)}${a.doel ? ` · ${a.doel}` : ""}`);
    for (const p of ps) delen.push(`  - proces: ${p.titel} (id ${p.id}) · eigenaar ${n(p.eigenaarId)} · ${p.stappen.length} stappen`);
  }

  delen.push("## Mensen");
  for (const m of k.mensen) delen.push(`- ${m.naam} (id ${m.id})${m.functie ? ` · ${m.functie}` : ""}${m.vaardigheden.length ? ` · kan: ${m.vaardigheden.join(", ")}` : ""}`);

  delen.push("## Systemen");
  for (const s of k.systemen) delen.push(`- ${s.naam} (id ${s.id})${s.soort ? ` · ${s.soort}` : ""} · eigenaar ${n(s.eigenaarId)}${s.data ? ` · data: ${s.data}` : ""}`);

  const l = lampjes(k);
  delen.push(`## Lampjes (${l.length})`);
  for (const x of l) delen.push(`- [${REGELS[x.regel]}] ${x.titel}`);

  return delen.filter(Boolean).join("\n");
}
