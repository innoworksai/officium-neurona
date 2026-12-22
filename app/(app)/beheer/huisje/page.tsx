import Link from "next/link";
import { redirect } from "next/navigation";
import { lampjes } from "@/lib/kaart/lampjes";
import { leesKaart } from "@/lib/kaart/repo";
import { LICENTIE_AANVRAGEN_URL, PAND_URL, leesInstelling, licentieStatus } from "@/lib/pand/dienst";
import { maakVorm } from "@/lib/pand/vorm";
import { vereisSessie } from "@/lib/neurona/sessie";
import { LicentieInvullen, Uitzetten } from "./Formulieren";

export const metadata = { title: "Het huisje" };

const REDEN = { geen: "geen licentie", ongeldig: "niet geldig", verlopen: "verlopen" } as const;

export default async function Huisje() {
  const s = await vereisSessie("/beheer/huisje");
  if (s.principal.role !== "admin") redirect("/");
  const [k, instelling] = await Promise.all([leesKaart(s.ctx), leesInstelling(s.tenantId)]);
  const status = await licentieStatus(instelling.licentie);
  const { vorm, bosje } = maakVorm(k, lampjes(k));
  const aan = status.bereikbaar && status.geldig;

  return (
    <div style={{ maxWidth: 900 }}>
      <div className="kop">
        <div>
          <p className="boven"><Link href="/beheer">Instellen</Link> · Het huisje</p>
          <h1>Het huisje</h1>
          <p className="intro">
            Het pand wordt getekend door de tekenaar: een gesloten programma van Innoworks dat hier naast de app draait, in je eigen omgeving. Er gaat niets naar Innoworks. Je hebt alleen een licentie nodig.
          </p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 28 }}>
        <div className="sectie-kop" style={{ marginBottom: 12 }}>
          <h3>Licentie</h3>
          {!status.bereikbaar ? <span className="tag brandt">tekenaar draait niet</span> : aan ? <span className="tag loopt">geldig</span> : <span className="tag">{REDEN[status.reden ?? "geen"]}</span>}
        </div>
        <dl className="feiten">
          <div><dt>Voor</dt><dd>{status.bereikbaar && status.voor ? status.voor : "–"}</dd></div>
          <div><dt>Niveau</dt><dd>{status.bereikbaar && status.niveau ? status.niveau : "–"}</dd></div>
          <div><dt>Geldig tot</dt><dd>{status.bereikbaar && status.tot ? status.tot : "–"}</dd></div>
          <div><dt>Nummer</dt><dd>{status.bereikbaar && status.nr ? status.nr : "–"}</dd></div>
          <div><dt>Tekenaar</dt><dd><code>{PAND_URL}</code></dd></div>
        </dl>
        {instelling.licentie && <div style={{ marginTop: 16 }}><Uitzetten /></div>}
      </div>

      <div className="raster r2" style={{ alignItems: "start" }}>
        <div className="card">
          <h3 style={{ marginBottom: 6 }}>{instelling.licentie ? "Andere licentie invullen" : "Licentie invullen"}</h3>
          <p className="stil klein" style={{ marginBottom: 14 }}>Plak de licentie die je van Innoworks hebt gekregen.</p>
          <LicentieInvullen heeft={Boolean(instelling.licentie)} />
        </div>
        <div className="card">
          <h3 style={{ marginBottom: 6 }}>Nog geen licentie?</h3>
          <p className="stil klein" style={{ marginBottom: 14 }}>Een gratis licentie vraag je één keer aan bij Innoworks, met je mailadres. Daarna werkt alles zonder contact met ons.</p>
          <a className="btn licht" href={LICENTIE_AANVRAGEN_URL} target="_blank" rel="noreferrer">Gratis licentie aanvragen</a>
        </div>
      </div>

      <div className="sectie">
        <div className="sectie-kop"><h2>Wat de tekenaar krijgt</h2><span className="stil klein">binnen je eigen omgeving, met nieuwe nummers</span></div>
        <p className="stil" style={{ marginBottom: 14 }}>Ook al draait de tekenaar bij jou, hij krijgt alleen de vorm: aantallen en ja/nee. Geen namen. Dit gaat niet naar Innoworks.</p>
        <pre className="code" style={{ maxHeight: 420, overflow: "auto" }}>{JSON.stringify(vorm, null, 2)}</pre>
      </div>

      <div className="sectie">
        <div className="sectie-kop"><h2>Wat de app zelf invult</h2><span className="stil klein">het sleutelbosje, alleen voor dit verzoek</span></div>
        <table className="tabel">
          <thead><tr><th>Nummer</th><th>Naam</th></tr></thead>
          <tbody>
            {[...bosje.entries()].map(([id, w]) => (
              <tr key={id}><td><code>{id}</code></td><td>{w.naam}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
