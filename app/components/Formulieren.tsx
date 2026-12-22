"use client";

import { useActionState, useEffect, useRef } from "react";
import { formOpslaan, type Uitkomst } from "../(app)/acties";

function Melding({ s }: { s: Uitkomst | null }) {
  if (!s) return null;
  return s.ok ? <span className="melding goed">Opgeslagen.</span> : <span className="melding fout">{s.fout}</span>;
}

function useFormulier(soort: "afdeling" | "mens" | "systeem", leegNaOpslaan: boolean) {
  const [staat, actie, bezig] = useActionState(formOpslaan.bind(null, soort), null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (staat?.ok && leegNaOpslaan) ref.current?.reset();
  }, [staat, leegNaOpslaan]);
  return { staat, actie, bezig, ref };
}

/** Lijst met bestaande namen, zodat eigenaar kiezen of nieuw typen allebei kan. */
export function MensenLijst({ id, mensen }: { id: string; mensen: string[] }) {
  return (
    <datalist id={id}>
      {mensen.map((m) => <option key={m} value={m} />)}
    </datalist>
  );
}

export function NieuweAfdeling({ mensen }: { mensen: string[] }) {
  const { staat, actie, bezig, ref } = useFormulier("afdeling", true);
  return (
    <form ref={ref} action={actie} className="card formulier" style={{ maxWidth: 760 }}>
      <div className="raster r3">
        <label className="veld">Naam<input name="naam" required placeholder="Verkoop" /></label>
        <label className="veld">Eigenaar<input name="eigenaar" list="mensen-a" placeholder="Naam van een persoon" /></label>
        <label className="veld">Waarvoor is hij er<input name="doel" placeholder="Aanvragen omzetten in opdrachten" /></label>
      </div>
      <MensenLijst id="mensen-a" mensen={mensen} />
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button className="btn" disabled={bezig}>Toevoegen</button>
        <Melding s={staat} />
      </div>
    </form>
  );
}

export function AfdelingBewerken({ id, naam, doel, eigenaar, mensen }: { id: string; naam: string; doel: string; eigenaar: string; mensen: string[] }) {
  const { staat, actie, bezig } = useFormulier("afdeling", false);
  return (
    <form action={actie} className="card formulier">
      <input type="hidden" name="id" value={id} />
      <div className="raster r3">
        <label className="veld">Naam<input name="naam" required defaultValue={naam} /></label>
        <label className="veld">Eigenaar<input name="eigenaar" list="mensen-b" defaultValue={eigenaar} placeholder="Leeg = geen eigenaar" /></label>
        <label className="veld">Waarvoor is hij er<input name="doel" defaultValue={doel} /></label>
      </div>
      <MensenLijst id="mensen-b" mensen={mensen} />
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button className="btn licht klein" disabled={bezig}>Opslaan</button>
        <Melding s={staat} />
      </div>
    </form>
  );
}

export function MensFormulier({ mens }: { mens?: { id: string; naam: string; functie: string; email: string | null; vaardigheden: string[] } }) {
  const { staat, actie, bezig, ref } = useFormulier("mens", !mens);
  return (
    <form ref={ref} action={actie} className="rij-mens">
      {mens && <input type="hidden" name="id" value={mens.id} />}
      <input className="invoer" name="naam" required placeholder="Naam" defaultValue={mens?.naam} />
      <input className="invoer" name="functie" placeholder="Functie" defaultValue={mens?.functie} />
      <input className="invoer" name="vaardigheden" placeholder="Kan goed (komma's)" defaultValue={mens?.vaardigheden.join(", ")} />
      <input className="invoer" name="email" type="email" placeholder="E-mail" defaultValue={mens?.email ?? ""} />
      <button className="btn licht klein" disabled={bezig}>{mens ? "Opslaan" : "Toevoegen"}</button>
      <Melding s={staat && !staat.ok ? staat : null} />
    </form>
  );
}

export function SysteemFormulier({ systeem, mensen }: { systeem?: { id: string; naam: string; soort: string; data: string; eigenaar: string }; mensen: string[] }) {
  const { staat, actie, bezig, ref } = useFormulier("systeem", !systeem);
  const lijstId = `mensen-s-${systeem?.id ?? "nieuw"}`;
  return (
    <form ref={ref} action={actie} className="rij-mens">
      {systeem && <input type="hidden" name="id" value={systeem.id} />}
      <input className="invoer" name="naam" required placeholder="Naam, bijv. Exact Online" defaultValue={systeem?.naam} />
      <input className="invoer" name="soort" placeholder="Soort (boekhouding, crm…)" defaultValue={systeem?.soort} />
      <input className="invoer" name="eigenaar" list={lijstId} placeholder="Eigenaar" defaultValue={systeem?.eigenaar} />
      <input className="invoer" name="data" placeholder="Welke data, en waar" defaultValue={systeem?.data} />
      <button className="btn licht klein" disabled={bezig}>{systeem ? "Opslaan" : "Toevoegen"}</button>
      <MensenLijst id={lijstId} mensen={mensen} />
      <Melding s={staat && !staat.ok ? staat : null} />
    </form>
  );
}
