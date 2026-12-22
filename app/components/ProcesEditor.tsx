"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FREQUENTIES, FREQUENTIE_LABEL, type Frequentie, type Kans, type Stap } from "@/lib/kaart/model";
import { procesOpslaan } from "../(app)/acties";
import { MensenLijst } from "./Formulieren";

export type ProcesDraft = {
  id?: string;
  afdeling: string;
  titel: string;
  aanleiding: string;
  resultaat: string;
  frequentie: Frequentie;
  eigenaar: string;
  kenners: string[];
  stappen: Stap[];
  kansen: Kans[];
  toelichting: string;
};

const legeStap = (): Stap => ({ stap: "", wie: "", systeem: "", tijd: "", handwerk: false, knelpunt: "" });
const legeKans = (): Kans => ({ naam: "", impact: "midden", haalbaarheid: "midden", horizon: "nu", effect: "", mens: false });

export function ProcesEditor({ initial, afdelingen, mensen }: { initial: ProcesDraft; afdelingen: { id: string; naam: string }[]; mensen: string[] }) {
  const router = useRouter();
  const [p, setP] = useState<ProcesDraft>({ ...initial, stappen: initial.stappen.length ? initial.stappen : [legeStap()] });
  const [kenners, setKenners] = useState(initial.kenners.join(", "));
  const [bezig, start] = useTransition();
  const [fout, setFout] = useState("");

  const stap = (i: number, patch: Partial<Stap>) => setP({ ...p, stappen: p.stappen.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const kans = (i: number, patch: Partial<Kans>) => setP({ ...p, kansen: p.kansen.map((k, j) => (j === i ? { ...k, ...patch } : k)) });

  const opslaan = () =>
    start(async () => {
      if (!p.titel.trim()) return setFout("Geef het proces een titel.");
      const r = await procesOpslaan({ ...p, kenners: kenners.split(",").map((x) => x.trim()).filter(Boolean) });
      if (!r.ok) return setFout(r.fout);
      router.push(`/processen/${r.id}`);
      router.refresh();
    });

  return (
    <div className="formulier">
      <div className="raster r3">
        <label className="veld">Titel<input value={p.titel} onChange={(e) => setP({ ...p, titel: e.target.value })} placeholder="Offerte maken na schouwing" /></label>
        <label className="veld">Afdeling
          <select value={p.afdeling} onChange={(e) => setP({ ...p, afdeling: e.target.value })}>
            {afdelingen.map((a) => <option key={a.id} value={a.id}>{a.naam}</option>)}
          </select>
        </label>
        <label className="veld">Hoe vaak
          <select value={p.frequentie} onChange={(e) => setP({ ...p, frequentie: e.target.value as Frequentie })}>
            {FREQUENTIES.map((f) => <option key={f} value={f}>{FREQUENTIE_LABEL[f]}</option>)}
          </select>
        </label>
        <label className="veld">Aanleiding: wanneer start het?<input value={p.aanleiding} onChange={(e) => setP({ ...p, aanleiding: e.target.value })} /></label>
        <label className="veld">Resultaat: wanneer is het klaar?<input value={p.resultaat} onChange={(e) => setP({ ...p, resultaat: e.target.value })} /></label>
        <label className="veld">Eigenaar<input list="mensen-p" value={p.eigenaar} onChange={(e) => setP({ ...p, eigenaar: e.target.value })} placeholder="Leeg = geen eigenaar" /></label>
      </div>
      <label className="veld">Wie weten nog meer hoe dit werkt? (namen, komma&apos;s)
        <input list="mensen-p" value={kenners} onChange={(e) => setKenners(e.target.value)} />
      </label>
      <MensenLijst id="mensen-p" mensen={mensen} />

      <div>
        <h3 style={{ marginBottom: 10 }}>Stappen</h3>
        <div className="rij-edit rij-kop"><span>Wat gebeurt er</span><span>Wie</span><span>Systeem</span><span>Tijd</span><span>Handwerk</span><span>Waar schuurt het</span><span /></div>
        {p.stappen.map((s, i) => (
          <div key={i} className="rij-edit">
            <input className="invoer" value={s.stap} onChange={(e) => stap(i, { stap: e.target.value })} />
            <input className="invoer" value={s.wie} onChange={(e) => stap(i, { wie: e.target.value })} />
            <input className="invoer" value={s.systeem} onChange={(e) => stap(i, { systeem: e.target.value })} />
            <input className="invoer" value={s.tijd} onChange={(e) => stap(i, { tijd: e.target.value })} />
            <label className="klein" style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input type="checkbox" checked={s.handwerk} onChange={(e) => stap(i, { handwerk: e.target.checked })} /> ja
            </label>
            <input className="invoer" value={s.knelpunt} onChange={(e) => stap(i, { knelpunt: e.target.value })} />
            <button type="button" className="x" aria-label="Stap verwijderen" onClick={() => setP({ ...p, stappen: p.stappen.filter((_, j) => j !== i) })}>×</button>
          </div>
        ))}
        <button type="button" className="btn licht klein" onClick={() => setP({ ...p, stappen: [...p.stappen, legeStap()] })}>+ Stap</button>
        <p className="stil klein" style={{ marginTop: 8 }}>Handwerk = steeds hetzelfde overtypen, kopiëren of nabellen. Bij een dagelijks of wekelijks proces gaat dan een lampje aan.</p>
      </div>

      <div>
        <h3 style={{ marginBottom: 10 }}>AI-kansen</h3>
        {p.kansen.length > 0 && <div className="rij-edit kans rij-kop"><span>Kans</span><span>Impact</span><span>Haalbaarheid</span><span>Horizon</span><span>Effect</span><span>Mens beslist</span><span /></div>}
        {p.kansen.map((c, i) => (
          <div key={i} className="rij-edit kans">
            <input className="invoer" value={c.naam} onChange={(e) => kans(i, { naam: e.target.value })} />
            <select className="invoer" value={c.impact} onChange={(e) => kans(i, { impact: e.target.value as Kans["impact"] })}>
              <option value="laag">laag</option><option value="midden">midden</option><option value="hoog">hoog</option>
            </select>
            <select className="invoer" value={c.haalbaarheid} onChange={(e) => kans(i, { haalbaarheid: e.target.value as Kans["haalbaarheid"] })}>
              <option value="laag">lastig</option><option value="midden">middel</option><option value="hoog">makkelijk</option>
            </select>
            <select className="invoer" value={c.horizon} onChange={(e) => kans(i, { horizon: e.target.value as Kans["horizon"] })}>
              <option value="nu">nu</option><option value="volgend">volgend</option><option value="later">later</option>
            </select>
            <input className="invoer" value={c.effect} onChange={(e) => kans(i, { effect: e.target.value })} />
            <label className="klein" style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input type="checkbox" checked={c.mens} onChange={(e) => kans(i, { mens: e.target.checked })} /> ja
            </label>
            <button type="button" className="x" aria-label="Kans verwijderen" onClick={() => setP({ ...p, kansen: p.kansen.filter((_, j) => j !== i) })}>×</button>
          </div>
        ))}
        <button type="button" className="btn licht klein" onClick={() => setP({ ...p, kansen: [...p.kansen, legeKans()] })}>+ Kans</button>
      </div>

      <label className="veld">Toelichting, afspraken, uitzonderingen
        <textarea value={p.toelichting} onChange={(e) => setP({ ...p, toelichting: e.target.value })} />
      </label>

      <div className="opslaanbalk">
        <button className="btn" disabled={bezig} onClick={opslaan}>{bezig ? "Opslaan…" : "Opslaan"}</button>
        <button className="btn licht" type="button" onClick={() => router.back()}>Annuleren</button>
        {fout && <span className="melding fout">{fout}</span>}
      </div>
    </div>
  );
}
