import { listFiles } from "@/lib/context-engine/notes";
import { vereisSessie } from "@/lib/neurona/sessie";
import { LibraryClient } from "../../components/LibraryClient";

export const metadata = { title: "Kennisbank" };

export default async function Kennis() {
  const s = await vereisSessie("/kennis");
  const files = await listFiles(s.ctx, s.principal);
  return (
    <div>
      <div className="kop">
        <div>
          <p className="boven">Naast de kaart</p>
          <h1>Kennisbank</h1>
          <p className="intro">Werkwijzen, afspraken en uitleg die niet in de kaart passen. Je eigen AI leest hier mee, met precies jouw rechten.</p>
        </div>
      </div>
      <LibraryClient initialFiles={files} />
    </div>
  );
}
