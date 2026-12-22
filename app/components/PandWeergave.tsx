import Link from "next/link";
import type { Lampje } from "@/lib/kaart/lampjes";
import type { Kaart } from "@/lib/kaart/repo";
import { haalPand, leesInstelling, type PandUitkomst } from "@/lib/pand/dienst";
import { maakVorm } from "@/lib/pand/vorm";

/**
 * Het huisje in de app. De tekening komt van de tekenaar: het gesloten programma
 * van Innoworks dat naast deze app draait, bij de klant zelf. De namen zet deze
 * server erin, uit het sleutelbosje. Lukt het niet (geen licentie, verlopen,
 * tekenaar niet bereikbaar), dan staan de lampjes gewoon als lijst eronder.
 */

const REDEN: Record<Exclude<PandUitkomst, { ok: true }>["reden"], string> = {
  "geen-licentie": "Het huisje staat nog uit. Vul een licentie in om je kaart als pand te zien. Gratis aan te vragen bij Innoworks.",
  "licentie-ongeldig": "De licentie voor het huisje is niet geldig.",
  "licentie-verlopen": "De licentie voor het huisje is verlopen. Je gegevens werken gewoon door; het huisje komt terug na verlengen.",
  "geen-tekenaar": "De tekenaar draait niet. Je gegevens zijn er gewoon; het huisje komt terug zodra de tekenaar weer draait.",
  ongeldig: "Het huisje kwam niet in de verwachte vorm terug en is daarom niet getoond.",
};

export async function PandWeergave({ kaart, lampjes, naam, tenantId, beheerder }: { kaart: Kaart; lampjes: Lampje[]; naam: string; tenantId: string; beheerder: boolean }) {
  const instelling = await leesInstelling(tenantId);
  const { vorm, bosje } = maakVorm(kaart, lampjes);
  const uitkomst = await haalPand(vorm, instelling.licentie);

  if (!uitkomst.ok) {
    return (
      <div className="pand-leeg">
        <div>
          <p className="boven">Het huisje</p>
          <p style={{ margin: 0, maxWidth: 560 }}>{REDEN[uitkomst.reden]}</p>
        </div>
        {beheerder && <Link className="btn licht" href="/beheer/huisje">{uitkomst.reden === "geen-licentie" ? "Huisje aanzetten" : "Bekijk de licentie"}</Link>}
      </div>
    );
  }

  const a = uitkomst.antwoord;
  return (
    <div className="pand-frame" style={{ aspectRatio: `${a.breedte} / ${a.hoogte}` }}>
      {/* Getekend door de tekenaar in je eigen omgeving, gecontroleerd op scripts en links. */}
      <div className="pand-svg" dangerouslySetInnerHTML={{ __html: a.svg }} />
      {a.plekken.map((p) => {
        const wie = p.soort === "koers" ? { naam: "Koers", href: "/koers" } : bosje.get(p.id);
        if (!wie) return null;
        const stijl = { left: `${p.links}%`, top: `${p.boven}%` };
        if (p.soort === "kelder") {
          return (
            <Link key={p.id} href={wie.href} className={`dn-sys ${p.toon === "empty" ? "is-los" : ""}`} style={stijl}>
              {wie.naam}
            </Link>
          );
        }
        return (
          <Link key={p.id} href={wie.href} className={`dn-tag ${p.toon === "stalled" ? "is-stalled" : p.toon === "empty" ? "is-empty" : ""}`} style={stijl}>
            <i className="dn-tag__dot" style={{ ["--fill" as string]: p.fill }} aria-hidden="true" />
            <b>{wie.naam}</b>
            <span>{p.status}</span>
            <em className="dn-tag__flow" aria-hidden="true">
              {p.flow.map((s, i) => <i key={i} data-s={s} />)}
            </em>
          </Link>
        );
      })}
      <span className="pand-voorbeeld">
        {naam}
        {a.niveau === "gratis" ? " · huisje van Officium" : ""}
      </span>
    </div>
  );
}
