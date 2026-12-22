"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Koers } from "@/lib/kaart/model";
import { koersOpslaan } from "../../acties";

const regels = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

export function KoersEditor({ initial }: { initial: Koers }) {
  const router = useRouter();
  const [bezig, start] = useTransition();
  const [k, setK] = useState(initial);
  const [fout, setFout] = useState("");
  const [t, setT] = useState({
    afspraken: initial.afspraken.join("\n"),
    opbrengst: initial.opbrengst.join("\n"),
    mens: initial.mens_aan_het_stuur.join("\n"),
    nu: initial.horizonten.nu.join("\n"),
    volgend: initial.horizonten.volgend.join("\n"),
    later: initial.horizonten.later.join("\n"),
  });
  const T = (key: keyof typeof t, label: string, hint?: string) => (
    <label className="veld">{label}<textarea value={t[key]} placeholder={hint} onChange={(e) => setT({ ...t, [key]: e.target.value })} /></label>
  );
  const pijler = (i: number, veld: "titel" | "eigenaar" | "toelichting", v: string) =>
    setK({ ...k, pijlers: k.pijlers.map((p, j) => (j === i ? { ...p, [veld]: v } : p)) });

  const opslaan = () =>
    start(async () => {
      const r = await koersOpslaan({
        ...k,
        afspraken: regels(t.afspraken),
        opbrengst: regels(t.opbrengst),
        mens_aan_het_stuur: regels(t.mens),
        horizonten: { nu: regels(t.nu), volgend: regels(t.volgend), later: regels(t.later) },
        pijlers: k.pijlers.filter((p) => p.titel.trim()),
      });
      if (!r.ok) return setFout(r.fout);
      router.push("/koers");
      router.refresh();
    });

  return (
    <div className="formulier">
      <label className="veld">Ambitie: één zin die over drie jaar nog klopt
        <textarea style={{ minHeight: 70 }} value={k.ambitie} onChange={(e) => setK({ ...k, ambitie: e.target.value })} />
      </label>
      <div className="raster r2">
        <label className="veld">Horizonjaar<input type="number" value={k.horizon_jaar ?? ""} onChange={(e) => setK({ ...k, horizon_jaar: e.target.value ? Number(e.target.value) : undefined })} /></label>
        <label className="veld">Waarom nu<input value={k.waarom_nu} onChange={(e) => setK({ ...k, waarom_nu: e.target.value })} /></label>
      </div>
      {T("afspraken", "Afspraken die altijd gelden")}
      <div>
        <div className="rij-kop" style={{ marginBottom: 8 }}>Kernpijlers</div>
        {k.pijlers.map((p, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "1.2fr .8fr 2fr 32px", gap: 8, marginBottom: 8 }}>
            <input className="invoer" placeholder="Pijler" value={p.titel} onChange={(e) => pijler(i, "titel", e.target.value)} />
            <input className="invoer" placeholder="Eigenaar" value={p.eigenaar} onChange={(e) => pijler(i, "eigenaar", e.target.value)} />
            <input className="invoer" placeholder="Toelichting" value={p.toelichting} onChange={(e) => pijler(i, "toelichting", e.target.value)} />
            <button className="x" type="button" aria-label="Pijler verwijderen" onClick={() => setK({ ...k, pijlers: k.pijlers.filter((_, j) => j !== i) })}>×</button>
          </div>
        ))}
        <button className="btn licht klein" type="button" onClick={() => setK({ ...k, pijlers: [...k.pijlers, { titel: "", eigenaar: "", toelichting: "" }] })}>+ Pijler</button>
      </div>
      <div className="raster r3">{T("nu", "Horizon: nu")}{T("volgend", "Horizon: volgend")}{T("later", "Horizon: later")}</div>
      <div className="raster r2">{T("opbrengst", "Wat het moet opleveren", "Doorlooptijd offerte van 6 naar 1 dag")}{T("mens", "Mens aan het stuur", "Waar beslist altijd een mens?")}</div>
      <div className="opslaanbalk">
        <button className="btn" disabled={bezig} onClick={opslaan}>{bezig ? "Opslaan…" : "Opslaan"}</button>
        <button className="btn licht" type="button" onClick={() => router.back()}>Annuleren</button>
        {fout && <span className="melding fout">{fout}</span>}
      </div>
    </div>
  );
}
