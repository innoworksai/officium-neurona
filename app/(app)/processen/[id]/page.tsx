import Link from "next/link";
import { notFound } from "next/navigation";
import { lampjes } from "@/lib/kaart/lampjes";
import { FREQUENTIE_LABEL, HORIZON_LABEL, prioriteit } from "@/lib/kaart/model";
import { leesKaart } from "@/lib/kaart/repo";
import { vereisSessie } from "@/lib/neurona/sessie";
import { Verwijderknop } from "../../../components/Verwijderknop";

export default async function Proces({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await vereisSessie(`/processen/${id}`);
  const k = await leesKaart(s.ctx);
  const p = k.processen.find((x) => x.id === id);
  if (!p) notFound();
  const a = k.afdelingen.find((x) => x.id === p.afdelingId);
  const naam = new Map(k.mensen.map((m) => [m.id, m.naam]));
  const brandt = lampjes(k).filter((l) => l.id === p.id);
  const schrijven = s.principal.role !== "readonly";

  return (
    <>
      <div className="kop">
        <div>
          <p className="boven"><Link href={`/afdelingen/${p.afdelingId}`}>{a?.naam}</Link> · Proces</p>
          <h1>{p.titel}</h1>
          <div className="tags" style={{ marginTop: 14 }}>
            {p.eigenaarId ? <span className="tag loopt">Eigenaar: {naam.get(p.eigenaarId)}</span> : <span className="tag brandt">Geen eigenaar</span>}
            <span className="tag">{FREQUENTIE_LABEL[p.frequentie]}</span>
            {p.kenners.length > 0 && <span className="tag">Weten ook hoe het werkt: {p.kenners.map((x) => naam.get(x)).join(", ")}</span>}
          </div>
        </div>
        {schrijven && <Link className="btn" href={`/processen/${p.id}/bewerk`}>Bewerken</Link>}
      </div>

      {brandt.length > 0 && (
        <div className="card" style={{ marginBottom: 24, borderColor: "#f6b79f" }}>
          {brandt.map((b) => (
            <p key={b.regel} style={{ margin: "2px 0", display: "flex", gap: 8, alignItems: "center" }}><span className="stip brandt" /> {b.uitleg}</p>
          ))}
        </div>
      )}

      <div className="flow">
        <div className="eindpunt"><b>Aanleiding</b>{p.aanleiding || "—"}</div>
        {p.stappen.map((st, i) => (
          <div key={i} style={{ display: "flex" }}>
            <span className="pijl">→</span>
            <div className="flow-stap">
              <div className="nr"><span>STAP {i + 1}</span>{st.handwerk && <span className="tag brandt" style={{ fontSize: 10.5 }}>handwerk</span>}</div>
              <div className="titel">{st.stap}</div>
              <div className="flow-meta">
                {st.wie && <span data-k="wie">{st.wie}</span>}
                {st.systeem && <span data-k="waar">{st.systeem}</span>}
                {st.tijd && <span data-k="tijd">{st.tijd}</span>}
              </div>
              {st.knelpunt && <div className="knelpunt">{st.knelpunt}</div>}
            </div>
          </div>
        ))}
        <span className="pijl">→</span>
        <div className="eindpunt"><b>Resultaat</b>{p.resultaat || "—"}</div>
      </div>

      <div className="sectie">
        <div className="sectie-kop"><h2>AI-kansen</h2><Link className="stil klein" href="/kansen">Alle kansen →</Link></div>
        {p.kansen.length === 0 ? (
          <div className="leeg">Nog geen kansen. Kijk naar de stappen met handwerk of een knelpunt.</div>
        ) : (
          <div className="raster r2">
            {p.kansen.map((c) => (
              <div key={c.naam} className="card">
                <div className="tags" style={{ marginBottom: 8 }}>
                  <span className="tag"><span className={`stip ${prioriteit(c)}`} /> prioriteit {prioriteit(c)}</span>
                  <span className="tag">{HORIZON_LABEL[c.horizon]}</span>
                  {c.mens && <span className="tag loopt">mens beslist</span>}
                </div>
                <h3>{c.naam}</h3>
                <p className="klein" style={{ margin: "6px 0 0", color: "var(--tekst)" }}>{c.effect}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {p.toelichting && (
        <div className="sectie" style={{ maxWidth: 720, whiteSpace: "pre-wrap" }}>
          <h2 style={{ marginBottom: 10 }}>Toelichting</h2>
          {p.toelichting}
        </div>
      )}

      {schrijven && (
        <div className="sectie">
          <Verwijderknop soort="proces" id={p.id} naar={`/afdelingen/${p.afdelingId}`} vraag={`Proces ${p.titel} verwijderen?`} />
        </div>
      )}
    </>
  );
}
