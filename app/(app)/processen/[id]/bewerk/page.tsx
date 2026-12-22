import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { leesKaart } from "@/lib/kaart/repo";
import { vereisSessie } from "@/lib/neurona/sessie";
import { ProcesEditor } from "../../../../components/ProcesEditor";

export const metadata = { title: "Proces bewerken" };

export default async function Bewerk({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await vereisSessie(`/processen/${id}/bewerk`);
  if (s.principal.role === "readonly") redirect(`/processen/${id}`);
  const k = await leesKaart(s.ctx);
  const p = k.processen.find((x) => x.id === id);
  if (!p) notFound();
  const naam = new Map(k.mensen.map((m) => [m.id, m.naam]));
  return (
    <>
      <div className="kop"><div><p className="boven"><Link href={`/processen/${p.id}`}>Proces</Link> · Bewerken</p><h1>{p.titel}</h1></div></div>
      <ProcesEditor
        afdelingen={k.afdelingen.map((x) => ({ id: x.id, naam: x.naam }))}
        mensen={k.mensen.map((m) => m.naam)}
        initial={{
          id: p.id,
          afdeling: p.afdelingId,
          titel: p.titel,
          aanleiding: p.aanleiding,
          resultaat: p.resultaat,
          frequentie: p.frequentie,
          eigenaar: p.eigenaarId ? (naam.get(p.eigenaarId) ?? "") : "",
          kenners: p.kenners.map((x) => naam.get(x) ?? "").filter(Boolean),
          stappen: p.stappen,
          kansen: p.kansen,
          toelichting: p.toelichting,
        }}
      />
    </>
  );
}
