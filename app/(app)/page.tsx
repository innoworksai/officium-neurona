import Link from "next/link";
import { REGELS, lampjes } from "@/lib/kaart/lampjes";
import { leesKaart } from "@/lib/kaart/repo";
import { vereisSessie } from "@/lib/neurona/sessie";
import { bedrijfsnaam } from "@/lib/mcp/tools";
import { NieuweAfdeling } from "../components/Formulieren";
import { PandWeergave } from "../components/PandWeergave";

export const metadata = { title: "De kaart" };

const link = (soort: string, id: string) =>
  soort === "proces" ? `/processen/${id}` : soort === "afdeling" ? `/afdelingen/${id}` : soort === "mens" ? "/mensen" : "/systemen";

export default async function Kaart() {
  const s = await vereisSessie();
  const [k, naam] = await Promise.all([leesKaart(s.ctx), bedrijfsnaam(s.tenantId)]);
  const l = lampjes(k);
  const leeg = k.afdelingen.length === 0;

  return (
    <>
      <div className="kop">
        <div>
          <p className="boven">{naam}</p>
          <h1>{leeg ? "Je pand staat nog leeg." : l.length ? "Zie waar het brandt." : "Alles loopt."}</h1>
          <p className="intro">
            {leeg
              ? "Koppel je eigen AI en laat die je bedrijf in een uur in kaart brengen. Of zet hieronder je eerste afdeling neer."
              : "Elke kamer is een afdeling. Bovenin de koers, in de kelder de systemen. Waar het het hardst brandt, gloeit het."}
          </p>
        </div>
        {leeg && <Link className="btn" href="/koppelen">Koppel je AI</Link>}
      </div>

      <PandWeergave kaart={k} lampjes={l} naam={naam} tenantId={s.tenantId} beheerder={s.principal.role === "admin"} />

      <div className="sectie kaart-onder">
        <div>
          <div className="sectie-kop"><h2>Waar het brandt</h2><span className="stil klein">Vaste regels, geen gok.</span></div>
          {l.length === 0 ? (
            <div className="leeg">{leeg ? "Nog niets om te tonen." : "Geen lampjes aan. Elke afdeling en elk systeem heeft een eigenaar, en niemand zit op te veel stoelen."}</div>
          ) : (
            <div className="lijst">
              {l.map((x) => (
                <Link key={x.regel + x.id} className="rij" href={link(x.soort, x.id)}>
                  <div>
                    <div className="t" style={{ display: "flex", gap: 10, alignItems: "center" }}><span className="stip brandt" /> {x.titel}</div>
                    <div className="stil klein" style={{ marginTop: 4, paddingLeft: 17 }}>{x.uitleg}</div>
                  </div>
                  <span className="tag">{REGELS[x.regel]}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
        <aside className="dossier" aria-label="De kaart in cijfers">
          <div className="dossier-kop">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 10.5 12 4l9 6.5" /><path d="M5 9.5V20h14V9.5" /><path d="M10 20v-5h4v5" /></svg>
            {naam}
            <span>Kaart</span>
          </div>
          <div className="bedrag"><p>Lampjes aan</p><strong>{l.length}</strong></div>
          <dl className="feiten">
            <div><dt>Afdelingen</dt><dd>{k.afdelingen.length}</dd></div>
            <div><dt>Processen</dt><dd>{k.processen.length}</dd></div>
            <div><dt>Mensen</dt><dd>{k.mensen.length}</dd></div>
            <div><dt>Systemen</dt><dd>{k.systemen.length}</dd></div>
            <div><dt>AI-kansen</dt><dd>{k.processen.reduce((n, p) => n + p.kansen.length, 0)}</dd></div>
          </dl>
        </aside>
      </div>

      {s.principal.role !== "readonly" && (
        <div className="sectie">
          <div className="sectie-kop"><h2>Afdeling bijbouwen</h2></div>
          <NieuweAfdeling mensen={k.mensen.map((m) => m.naam)} />
        </div>
      )}
    </>
  );
}
