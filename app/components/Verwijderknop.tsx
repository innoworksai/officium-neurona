"use client";

import { useTransition } from "react";
import { verwijderen } from "../(app)/acties";
import type { Soort } from "@/lib/kaart/repo";

export function Verwijderknop({ soort, id, naar, vraag }: { soort: Soort; id: string; naar: string; vraag: string }) {
  const [bezig, start] = useTransition();
  return (
    <button
      className="btn btn--danger klein"
      disabled={bezig}
      onClick={() => {
        if (confirm(vraag)) start(() => verwijderen(soort, id, naar));
      }}
    >
      Verwijderen
    </button>
  );
}
