import Link from "next/link";
import { notFound } from "next/navigation";
import { lampjes } from "@/lib/kaart/lampjes";
import { FREQUENTIE_LABEL } from "@/lib/kaart/model";
import { leesKaart } from "@/lib/kaart/repo";
import { vereisSessie } from "@/lib/neurona/sessie";
import { AfdelingBewerken } from "../../../components/Formulieren";
import { Verwijderknop } from "../../../components/Verwijderknop";

export default async function Afdeling({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await vereisSessie(`/afdelingen/${id}`);
  const k = await leesKaart(s.ctx);
  const a = k.afdelingen.find((x) => x.id === id);
  if (!a) notFound();
  const naam = new Map(k.mensen.map((m) => [m.id, m.naam]));
  const ps = k.processen.filter((p) => p.afdelingId === id);
  const l = lampjes(k);
  const schrijven = s.principal.role !== "readonly";

  return (
    <>
      <div className="kop">
        <div>
          <p className="boven"><Link href="/">De kaart</Link> · Afdeling</p>
          <h1>{a.naam}</h1>
          <p className="intro">{a.doel || <span className="stil">Nog geen doel beschreven.</span>}</p>
          <div className="tags" style={{ marginTop: 12 }}>
            {a.eigenaarId ? <span className="tag loopt">Eigenaar: {naam.get(a.eigenaarId)}</span> : <span className="tag brandt">Geen eigenaar</span>}
          </div>
        </div>
        {schrijven && <Link className="btn" href={`/processen/nieuw?afdeling=${a.id}`}>+ Proces</Link>}
      </div>

      <div className="sectie-kop"><h2>Processen</h2></div>
      {ps.length === 0 ? (
        <div className="leeg">Nog geen processen. Begin met het proces dat de meeste tijd kost of het vaakst misgaat.</div>
      ) : (
        <div className="lijst">
          {ps.map((p) => {
            const brandt = l.filter((x) => x.id === p.id);
            return (
              <Link key={p.id} href={`/processen/${p.id}`} className="rij">
                <div>
                  <div className="t" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <span className={`stip ${brandt.length ? "brandt" : "loopt"}`} /> {p.titel}
                  </div>
                  <div className="stil klein">
                    {p.eigenaarId ? naam.get(p.eigenaarId) : "geen eigenaar"} · {FREQUENTIE_LABEL[p.frequentie]} · {p.stappen.length} stappen
                    {brandt.length ? ` · ${brandt.map((b) => b.titel.split(" · ")[1]).join(", ")}` : ""}
                  </div>
                </div>
                <span className="tag">{p.kansen.length} AI-kansen</span>
              </Link>
            );
          })}
        </div>
      )}

      {schrijven && (
        <div className="sectie">
          <div className="sectie-kop"><h2>Afdeling aanpassen</h2></div>
          <AfdelingBewerken id={a.id} naam={a.naam} doel={a.doel} eigenaar={a.eigenaarId ? (naam.get(a.eigenaarId) ?? "") : ""} mensen={k.mensen.map((m) => m.naam)} />
          <div style={{ marginTop: 12 }}>
            <Verwijderknop soort="afdeling" id={a.id} naar="/" vraag={`Afdeling ${a.naam} en haar ${ps.length} processen verwijderen? Dit kan niet ongedaan worden.`} />
          </div>
        </div>
      )}
    </>
  );
}
