import { leesKaart } from "@/lib/kaart/repo";
import { vereisSessie } from "@/lib/neurona/sessie";
import { SysteemFormulier } from "../../components/Formulieren";

export const metadata = { title: "Systemen" };

export default async function Systemen() {
  const s = await vereisSessie("/systemen");
  const k = await leesKaart(s.ctx);
  const naam = new Map(k.mensen.map((m) => [m.id, m.naam]));
  const mensen = k.mensen.map((m) => m.naam);
  return (
    <>
      <div className="kop">
        <div>
          <p className="boven">De kaart · deel 5</p>
          <h1>Systemen</h1>
          <p className="intro">Welke tools jullie gebruiken, wie er eigenaar van is en welke data waar staat. Een systeem zonder eigenaar zet een lampje aan.</p>
        </div>
      </div>
      <div className="rij-mens rij-kop" style={{ borderBottom: "none" }}><span>Naam</span><span>Soort</span><span>Eigenaar</span><span>Data en waar</span><span /></div>
      {k.systemen.map((x) => (
        <div key={x.id}>
          <SysteemFormulier mensen={mensen} systeem={{ id: x.id, naam: x.naam, soort: x.soort, data: x.data, eigenaar: x.eigenaarId ? (naam.get(x.eigenaarId) ?? "") : "" }} />
          {!x.eigenaarId && <div className="tags" style={{ margin: "-2px 0 10px" }}><span className="tag brandt">geen eigenaar</span></div>}
        </div>
      ))}
      <div className="sectie">
        <h3 style={{ marginBottom: 8 }}>Systeem toevoegen</h3>
        <SysteemFormulier mensen={mensen} />
      </div>
    </>
  );
}
