"use client";

import { useActionState, useTransition } from "react";
import { huisjeLicentie, huisjeUit } from "../../acties";

export function LicentieInvullen({ heeft }: { heeft: boolean }) {
  const [staat, actie, bezig] = useActionState(huisjeLicentie, null);
  return (
    <form action={actie} className="formulier">
      <label className="veld">Licentie<textarea name="licentie" placeholder="NEU1.…" autoComplete="off" required style={{ minHeight: 84, fontFamily: "var(--f-mono)", fontSize: 12 }} /></label>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button className="btn" disabled={bezig}>{bezig ? "Controleren…" : heeft ? "Licentie vervangen" : "Huisje aanzetten"}</button>
        {staat && (staat.ok ? <span className="melding goed">Opgeslagen. Het huisje staat op de kaart.</span> : <span className="melding fout">{staat.fout}</span>)}
      </div>
    </form>
  );
}

export function Uitzetten() {
  const [bezig, start] = useTransition();
  return (
    <button className="btn btn--danger klein" disabled={bezig} onClick={() => confirm("Het huisje uitzetten? Je gegevens blijven gewoon staan.") && start(() => huisjeUit())}>
      Huisje uitzetten
    </button>
  );
}
