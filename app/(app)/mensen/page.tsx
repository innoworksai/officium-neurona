import { leesKaart } from "@/lib/kaart/repo";
import { lampjes } from "@/lib/kaart/lampjes";
import { vereisSessie } from "@/lib/neurona/sessie";
import { MensFormulier } from "../../components/Formulieren";

export const metadata = { title: "Mensen" };

export default async function Mensen() {
  const s = await vereisSessie("/mensen");
  const k = await leesKaart(s.ctx);
  const brandt = new Set(lampjes(k).filter((l) => l.soort === "mens").map((l) => l.id));
  const stoelen = (id: string) =>
    k.afdelingen.filter((a) => a.eigenaarId === id).length + k.processen.filter((p) => p.eigenaarId === id).length;
  const kent = (id: string) => k.processen.filter((p) => p.kenners.includes(id)).length;

  return (
    <>
      <div className="kop">
        <div>
          <p className="boven">De kaart · deel 4</p>
          <h1>Mensen</h1>
          <p className="intro">Wie je hebt en wat ze kunnen. Geen salarissen, geen BSN, geen ziekmeldingen: die horen hier niet.</p>
        </div>
      </div>
      <div className="rij-mens rij-kop" style={{ borderBottom: "none" }}><span>Naam</span><span>Functie</span><span>Kan goed</span><span>E-mail</span><span /></div>
      {k.mensen.map((m) => (
        <div key={m.id}>
          <MensFormulier mens={m} />
          <div className="tags" style={{ margin: "-2px 0 10px" }}>
            <span className="tag">eigenaar van {stoelen(m.id)}</span>
            {kent(m.id) > 0 && <span className="tag">kent {kent(m.id)} processen</span>}
            {m.userId && <span className="tag loopt">logt in</span>}
            {brandt.has(m.id) && <span className="tag brandt">te veel stoelen</span>}
          </div>
        </div>
      ))}
      <div className="sectie">
        <h3 style={{ marginBottom: 8 }}>Persoon toevoegen</h3>
        <MensFormulier />
      </div>
    </>
  );
}
