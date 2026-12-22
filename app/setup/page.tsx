import { redirect } from "next/navigation";
import { Merk } from "../components/Merk";
import { isNieuw } from "@/lib/neurona/setup";

export const dynamic = "force-dynamic";
export const metadata = { title: "Inrichten" };

export default async function Setup({ searchParams }: { searchParams: Promise<{ fout?: string }> }) {
  if (!(await isNieuw())) redirect("/");
  const { fout } = await searchParams;
  return (
    <div className="center">
      <form className="authcard" action="/api/setup" method="post">
        <Merk />
        <h2 style={{ marginTop: 22 }}>Welkom. Eerst even inrichten.</h2>
        <p className="stil klein" style={{ marginTop: 8 }}>
          De database staat klaar. Vul je bedrijf en je eigen account in; jij wordt beheerder. Daarna koppel je je eigen AI en vult die de kaart samen met jou.
        </p>
        {fout ? <div className="melding fout">{fout}</div> : null}
        {process.env.NEURONA_SETUPCODE ? (
          <>
            <label htmlFor="setupcode">Setup-code (uit het inrichtscript)</label>
            <input id="setupcode" name="setupcode" required autoComplete="off" />
          </>
        ) : null}
        <label htmlFor="bedrijf">Bedrijfsnaam</label>
        <input id="bedrijf" name="bedrijf" required maxLength={120} />
        <label htmlFor="naam">Je naam</label>
        <input id="naam" name="naam" required maxLength={120} autoComplete="name" />
        <label htmlFor="email">E-mail</label>
        <input id="email" name="email" type="email" required autoComplete="email" />
        <label htmlFor="wachtwoord">Wachtwoord (minstens 10 tekens)</label>
        <input id="wachtwoord" name="wachtwoord" type="password" required minLength={10} autoComplete="new-password" />
        <button className="btn" type="submit" style={{ width: "100%", marginTop: 22 }}>Inrichten</button>
      </form>
    </div>
  );
}
