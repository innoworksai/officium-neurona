import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { systemDb } from "@/lib/db";
import { memberships, users } from "@/lib/db/schema";
import { vereisSessie } from "@/lib/neurona/sessie";
import { Gebruikers, Toevoegen } from "./Gebruikers";

export const metadata = { title: "Gebruikers en rollen" };

export default async function Beheer() {
  const s = await vereisSessie("/beheer");
  if (s.principal.role !== "admin") redirect("/");
  const leden = await systemDb
    .select({ id: users.id, email: users.email, naam: users.name, rol: memberships.role })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.tenantId, s.tenantId))
    .orderBy(users.email);

  return (
    <div style={{ maxWidth: 860 }}>
      <div className="kop">
        <div>
          <p className="boven">Instellen</p>
          <h1>Gebruikers en rollen</h1>
          <p className="intro">Rollen gelden overal: in de app én voor de AI die namens iemand werkt.</p>
        </div>
      </div>
      <div className="raster r3" style={{ marginBottom: 28 }}>
        <div className="card"><h3>Beheerder</h3><p className="stil klein" style={{ margin: "6px 0 0" }}>Alles, ook de koers en gebruikers.</p></div>
        <div className="card"><h3>Lid</h3><p className="stil klein" style={{ margin: "6px 0 0" }}>Afdelingen, processen, mensen, systemen en kennis bewerken.</p></div>
        <div className="card"><h3>Lezer</h3><p className="stil klein" style={{ margin: "6px 0 0" }}>Alleen lezen en vragen stellen.</p></div>
      </div>
      <a className="card" href="/beheer/huisje" style={{ marginBottom: 28, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span><b>Het huisje</b><br /><span className="stil klein">Sleutel, status en precies wat er naar Innoworks gaat</span></span>
        <span className="text-link">Openen →</span>
      </a>
      <Gebruikers leden={leden} ik={s.user.id} />
      <div className="sectie">
        <h3 style={{ marginBottom: 10 }}>Iemand toevoegen</h3>
        <Toevoegen />
      </div>
    </div>
  );
}
