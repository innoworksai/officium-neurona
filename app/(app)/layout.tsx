import Link from "next/link";
import { Merk } from "../components/Merk";
import { Nav } from "../components/Nav";
import { lampjes } from "@/lib/kaart/lampjes";
import { leesKaart } from "@/lib/kaart/repo";
import { vereisSessie } from "@/lib/neurona/sessie";

export const dynamic = "force-dynamic";

const ROL = { admin: "Beheerder", member: "Lid", readonly: "Lezer" } as const;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await vereisSessie();
  const k = await leesKaart(s.ctx);
  const aan = lampjes(k).length;
  const initialen = (s.user.name ?? s.user.email).split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  return (
    <>
      <header className="mast">
        <div className="mast-binnen">
          <Link href="/" aria-label="Naar de kaart"><Merk /></Link>
          <Nav lampjes={aan} />
          <div className="mast-rechts">
            <Link className="btn licht klein" href="/koppelen">AI koppelen</Link>
            <details className="gebruiker">
              <summary aria-label="Account">{initialen}</summary>
              <div className="gebruiker-menu">
                <span>{s.user.email}<br />{ROL[s.principal.role]}</span>
                {s.principal.role === "admin" && <Link href="/beheer">Gebruikers en rollen</Link>}
                {s.principal.role === "admin" && <Link href="/beheer/huisje">Het huisje</Link>}
                <Link href="/koppelen">AI koppelen</Link>
                <form action="/api/auth/logout" method="post"><button type="submit">Uitloggen</button></form>
              </div>
            </details>
          </div>
        </div>
      </header>
      <main className="hoofd">{children}</main>
    </>
  );
}
