import Link from "next/link";
import { redirect } from "next/navigation";
import { leesKaart } from "@/lib/kaart/repo";
import { vereisSessie } from "@/lib/neurona/sessie";
import { ProcesEditor } from "../../../components/ProcesEditor";

export const metadata = { title: "Proces in kaart brengen" };

export default async function Nieuw({ searchParams }: { searchParams: Promise<{ afdeling?: string }> }) {
  const s = await vereisSessie("/processen/nieuw");
  if (s.principal.role === "readonly") redirect("/");
  const k = await leesKaart(s.ctx);
  const { afdeling } = await searchParams;
  const a = k.afdelingen.find((x) => x.id === afdeling) ?? k.afdelingen[0];
  if (!a) redirect("/");
  return (
    <>
      <div className="kop">
        <div>
          <p className="boven"><Link href={`/afdelingen/${a.id}`}>{a.naam}</Link> · Nieuw proces</p>
          <h1>Proces in kaart brengen</h1>
          <p className="intro">Beschrijf het werk zoals het nú gaat, niet zoals het hoort. Sneller: vraag je eigen AI om het interview te doen.</p>
        </div>
      </div>
      <ProcesEditor
        afdelingen={k.afdelingen.map((x) => ({ id: x.id, naam: x.naam }))}
        mensen={k.mensen.map((m) => m.naam)}
        initial={{ afdeling: a.id, titel: "", aanleiding: "", resultaat: "", frequentie: "wekelijks", eigenaar: "", kenners: [], stappen: [], kansen: [], toelichting: "" }}
      />
    </>
  );
}
