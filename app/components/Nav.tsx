"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", label: "De kaart" },
  { href: "/koers", label: "Koers" },
  { href: "/mensen", label: "Mensen" },
  { href: "/systemen", label: "Systemen" },
  { href: "/kansen", label: "AI-kansen" },
  { href: "/kennis", label: "Kennisbank" },
];

export function Nav({ lampjes }: { lampjes: number }) {
  const pad = usePathname();
  const actief = (href: string) =>
    href === "/" ? pad === "/" || pad.startsWith("/afdelingen") || pad.startsWith("/processen") : pad.startsWith(href);
  return (
    <nav className="site-nav" aria-label="Hoofdmenu">
      {ITEMS.map((i) => (
        <Link key={i.href} href={i.href} aria-current={actief(i.href) ? "page" : undefined}>
          {i.label}
          {i.href === "/" && lampjes > 0 && <span className="nav-tel" aria-label={`${lampjes} lampjes aan`}>{lampjes}</span>}
          <span className="nav-mark" aria-hidden="true" />
        </Link>
      ))}
    </nav>
  );
}
