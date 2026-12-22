import Link from "next/link";
import { leesKaart } from "@/lib/kaart/repo";
import { vereisSessie } from "@/lib/neurona/sessie";

export const metadata = { title: "Koers" };

function Lijst({ items, leeg }: { items: string[]; leeg: string }) {
  if (!items.length) return <p className="stil klein" style={{ margin: 0 }}>{leeg}</p>;
  return <ul>{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;
}

export default async function Koers() {
  const s = await vereisSessie("/koers");
  const { koers: k } = await leesKaart(s.ctx);
  return (
    <>
      <div className="kop">
        <div>
          <p className="boven">De kaart · deel 1</p>
          <h1>Koers</h1>
          <p className="intro">Waar je heen wilt en de afspraken die altijd gelden. Alles op de kaart wordt hieraan getoetst.</p>
        </div>
        {s.principal.role === "admin" && <Link className="btn" href="/koers/bewerk">Bewerken</Link>}
      </div>
      <div className="canvas">
        <div className="blok ambitie">
          <h4>Ambitie{k.horizon_jaar ? ` · ${k.horizon_jaar}` : ""}</h4>
          <p>{k.ambitie || "Nog geen ambitie. Waar staat het bedrijf over drie jaar?"}</p>
        </div>
        <div className="blok s3"><h4>Waarom nu</h4><p style={{ margin: 0 }}>{k.waarom_nu || <span className="stil">—</span>}</p></div>
        <div className="blok s3"><h4>Afspraken die altijd gelden</h4><Lijst items={k.afspraken} leeg="Bijv. een offerte gaat nooit de deur uit zonder tweede paar ogen." /></div>
        <div className="blok s6">
          <h4>Kernpijlers</h4>
          {k.pijlers.length === 0 ? <p className="stil klein" style={{ margin: 0 }}>Drie tot vijf pijlers, elk met een eigenaar.</p> : (
            <div className="raster r3">
              {k.pijlers.map((p, i) => (
                <div key={i}>
                  <h3>{p.titel}</h3>
                  {p.eigenaar && <span className="tag" style={{ margin: "6px 0" }}>{p.eigenaar}</span>}
                  <p className="klein" style={{ marginTop: 6, color: "var(--tekst)" }}>{p.toelichting}</p>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="blok s6">
          <h4>Horizonten</h4>
          <div className="raster r3">
            {(["nu", "volgend", "later"] as const).map((h) => (
              <div key={h} className={`horizon ${h}`}>
                <h3 style={{ marginBottom: 6 }}>{h === "nu" ? "Nu" : h === "volgend" ? "Volgend" : "Later"}</h3>
                <Lijst items={k.horizonten[h]} leeg="—" />
              </div>
            ))}
          </div>
        </div>
        <div className="blok s3"><h4>Wat het moet opleveren</h4><Lijst items={k.opbrengst} leeg="Meetbaar: van … naar …" /></div>
        <div className="blok s3"><h4>Mens aan het stuur</h4><Lijst items={k.mens_aan_het_stuur} leeg="Waar beslist altijd een mens?" /></div>
      </div>
    </>
  );
}
