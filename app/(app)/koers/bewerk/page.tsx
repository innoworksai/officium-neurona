import { redirect } from "next/navigation";
import { leesKaart } from "@/lib/kaart/repo";
import { vereisSessie } from "@/lib/neurona/sessie";
import { KoersEditor } from "./KoersEditor";

export const metadata = { title: "Koers bewerken" };

export default async function Page() {
  const s = await vereisSessie("/koers/bewerk");
  if (s.principal.role !== "admin") redirect("/koers");
  const { koers } = await leesKaart(s.ctx);
  return (
    <>
      <div className="kop"><div><p className="boven">Koers</p><h1>Koers bewerken</h1><p className="intro">Eén regel per punt. Wat leeg blijft, verschijnt niet.</p></div></div>
      <KoersEditor initial={koers} />
    </>
  );
}
