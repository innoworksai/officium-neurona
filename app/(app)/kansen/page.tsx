import Link from "next/link";
import { HORIZON_LABEL, prioriteit } from "@/lib/kaart/model";
import { leesKaart } from "@/lib/kaart/repo";
import { vereisSessie } from "@/lib/neurona/sessie";

export const metadata = { title: "AI-kansen" };

const RIJEN = ["hoog", "midden", "laag"] as const;
const KOLOM = ["laag", "midden", "hoog"] as const;
const HOEK: Record<string, string> = { "hoog-hoog": "Hier beginnen", "hoog-laag": "De moeite waard, maar zwaar", "laag-hoog": "Meepakken", "laag-laag": "Voorlopig laten liggen" };

export default async function Kansen() {
  const s = await vereisSessie("/kansen");
  const k = await leesKaart(s.ctx);
  const afd = new Map(k.afdelingen.map((a) => [a.id, a.naam]));
  const alle = k.processen.flatMap((p) => p.kansen.map((c) => ({ ...c, proces: p })));

  return (
    <>
      <div className="kop">
        <div>
          <p className="boven">Uit de processen</p>
          <h1>AI-kansen</h1>
          <p className="intro">Elke kans hangt aan een proces en is gescoord op impact en haalbaarheid. Rechtsboven begin je.</p>
        </div>
      </div>
      {alle.length === 0 ? (
        <div className="leeg">Nog geen kansen. Ze ontstaan bij de processen: waar is handwerk of schuurt het?</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "24px 1fr", gap: 6 }}>
          <div style={{ writingMode: "vertical-rl", transform: "rotate(180deg)", textAlign: "center", fontSize: 11, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--stil)" }}>Impact →</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
            {RIJEN.map((i) =>
              KOLOM.map((h) => {
                const hier = alle.filter((c) => c.impact === i && c.haalbaarheid === h);
                const hoek = HOEK[`${i}-${h}`];
                return (
                  <div key={i + h} className="card" style={{ padding: 10, minHeight: 120, background: i === "hoog" && h === "hoog" ? "var(--koraal-zacht)" : undefined, display: "flex", flexDirection: "column", gap: 6 }}>
                    {hoek && <span className="rij-kop">{hoek}</span>}
                    {hier.map((c) => (
                      <Link key={c.proces.id + c.naam} href={`/processen/${c.proces.id}`} className="card" style={{ padding: "6px 8px", fontSize: 13 }}>
                        <span style={{ display: "flex", gap: 6, alignItems: "center" }}><span className={`stip ${prioriteit(c)}`} />{c.naam}</span>
                        <span className="stil" style={{ fontSize: 11 }}>{afd.get(c.proces.afdelingId)} · {HORIZON_LABEL[c.horizon]}{c.mens ? " · mens beslist" : ""}</span>
                      </Link>
                    ))}
                  </div>
                );
              }),
            )}
          </div>
          <div />
          <div className="rij-kop" style={{ textAlign: "center" }}>Haalbaarheid → (lastig · middel · makkelijk)</div>
        </div>
      )}
    </>
  );
}
