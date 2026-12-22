import { appAdres } from "@/lib/adres";
import { vereisSessie } from "@/lib/neurona/sessie";

export const metadata = { title: "AI koppelen" };

export default async function Koppelen({ searchParams }: { searchParams: Promise<{ welkom?: string }> }) {
  await vereisSessie("/koppelen");
  const { welkom } = await searchParams;
  const mcp = `${appAdres()}/api/mcp`;

  return (
    <div style={{ maxWidth: 760 }}>
      <div className="kop">
        <div>
          <p className="boven">{welkom ? "Ingericht. Nu de AI." : "Instellen"}</p>
          <h1>Koppel je eigen AI</h1>
          <p className="intro">
            Neurona heeft zelf geen AI. Je gebruikt de Claude, ChatGPT of Copilot die je al hebt. Die leest en schrijft in je kaart, met jouw rechten. Je data gaat nergens anders heen.
          </p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 28 }}>
        <div className="stil klein" style={{ marginBottom: 6 }}>Het adres van je kaart</div>
        <code className="code">{mcp}</code>
      </div>

      <h2>Claude</h2>
      <ol className="stappen">
        <li>Instellingen → Connectors → <b>Aangepaste connector toevoegen</b>.</li>
        <li>Plak het adres hierboven en klik op Verbinden.</li>
        <li>Log in met je Neurona-account en geef toegang.</li>
      </ol>

      <h2 style={{ marginTop: 28 }}>ChatGPT</h2>
      <ol className="stappen">
        <li>Instellingen → Apps en connectors → <b>Maken</b> (ontwikkelaarsmodus aan).</li>
        <li>Plak het adres. ChatGPT vindt zelf de inlogpagina.</li>
        <li>Log in met je Neurona-account.</li>
      </ol>

      <h2 style={{ marginTop: 28 }}>Microsoft Copilot</h2>
      <ol className="stappen">
        <li>In Copilot Studio: Tools → <b>Model Context Protocol</b> toevoegen.</li>
        <li>Plak het adres en kies OAuth 2.0 met dynamische registratie.</li>
      </ol>

      <h2 style={{ marginTop: 28 }}>Daarna: het interview</h2>
      <p style={{ color: "var(--tekst)" }}>Zeg tegen je AI:</p>
      <code className="code">Breng ons bedrijf in kaart met Officium Neurona.</code>
      <p className="stil klein" style={{ marginTop: 10 }}>
        Je AI haalt de interviewvragen op, stelt ze één voor één en schrijft de antwoorden direct in de kaart. In Claude kun je ook de prompt &quot;interview&quot; kiezen. Na ongeveer een uur staat de kaart en zie je waar het brandt.
      </p>
    </div>
  );
}
