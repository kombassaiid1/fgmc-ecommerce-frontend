"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import "./compact.css";

const TABS = [
  ["/mon-compte", "Mon compte"],
  ["/mon-compte/commandes", "Commandes"],
  ["/mon-compte/informations", "Informations"],
  ["/mon-compte/adresses", "Adresses"],
  ["/mon-compte/alertes", "Alertes"],
  ["/mon-compte/reductions", "Réductions"],
] as const;

/** One row to move between the parts of the account without going back to its front page. */
export function AccountTabs() {
  // The address may carry the language (/fr/…), so only the end of it is compared.
  const path = usePathname() ?? "";
  return (
    <nav aria-label="Rubriques de mon compte" className="mt">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={path.endsWith(href) ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
