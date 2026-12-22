"use client";

import { useActionState, useTransition } from "react";
import { gebruikerToevoegen, gebruikerVerwijderen, rolWijzigen } from "../acties";

const ROL = { admin: "Beheerder", member: "Lid", readonly: "Lezer" } as const;

export function Gebruikers({ leden, ik }: { leden: { id: string; email: string; naam: string | null; rol: string }[]; ik: string }) {
  const [bezig, start] = useTransition();
  return (
    <table className="tabel">
      <thead><tr><th>Naam</th><th>E-mail</th><th>Rol</th><th /></tr></thead>
      <tbody>
        {leden.map((l) => (
          <tr key={l.id}>
            <td>{l.naam}</td>
            <td className="stil">{l.email}</td>
            <td>
              <select className="invoer" style={{ width: 150 }} disabled={bezig || l.id === ik} value={l.rol} onChange={(e) => start(() => rolWijzigen(l.id, e.target.value))}>
                {Object.entries(ROL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </td>
            <td style={{ textAlign: "right" }}>
              {l.id !== ik && (
                <button className="btn btn--danger klein" disabled={bezig} onClick={() => confirm(`${l.email} de toegang ontnemen?`) && start(() => gebruikerVerwijderen(l.id))}>Toegang weghalen</button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Toevoegen() {
  const [staat, actie, bezig] = useActionState(gebruikerToevoegen, null);
  return (
    <form action={actie} className="card formulier">
      <div className="raster r2">
        <label className="veld">Naam<input name="naam" required /></label>
        <label className="veld">E-mail<input name="email" type="email" required /></label>
        <label className="veld">Rol
          <select name="rol" defaultValue="member">{Object.entries(ROL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="veld">Tijdelijk wachtwoord (min. 10 tekens)<input name="wachtwoord" type="text" minLength={10} required autoComplete="off" /></label>
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button className="btn" disabled={bezig}>Toevoegen</button>
        {staat && (staat.ok ? <span className="melding goed">Toegevoegd. Geef het wachtwoord zelf door.</span> : <span className="melding fout">{staat.fout}</span>)}
      </div>
    </form>
  );
}
