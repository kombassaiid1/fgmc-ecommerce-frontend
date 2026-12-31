import Link from "next/link";
import { ArrowUpRight, Images, LayoutTemplate, PanelBottom, PanelTop, Store } from "lucide-react";

import { pmFonts } from "../products/fonts";
import "../products/products-table.css";
import "./apparence.css";

/** The parts of a shop page, top to bottom, drawn as they sit on the screen. */
const ZONES = [
  {
    id: "header",
    title: "En-tête",
    description: "Logo, liens de navigation et réseaux sociaux.",
    href: "/admin_ben/apparence/header",
    icon: PanelTop,
  },
  {
    id: "body",
    title: "Page d’accueil",
    description: "Page builder : hero, offres du jour, produits en vedette et disposition des images.",
    href: "/admin_ben/page-builder",
    icon: LayoutTemplate,
  },
  {
    id: "footer",
    title: "Pied de page",
    description: "Couleurs, colonnes de liens, bandeau d’appel et mentions.",
    href: "/admin_ben/apparence/footer",
    icon: PanelBottom,
  },
] as const;

/** A sketch of the zone: plain bars, only there to say which part of the page it is. */
function Sketch({ id }: { id: (typeof ZONES)[number]["id"] }) {
  const bars = { header: 6, body: 7, footer: 9 }[id];
  return (
    <span className={`ap-sketch is-${id}`} aria-hidden="true">
      {Array.from({ length: bars }, (_, index) => (
        <i key={index} />
      ))}
    </span>
  );
}

export default function AdminAppearancePage() {
  return (
    <div className={`pm ap ${pmFonts}`}>
      <header className="ap-head">
        <div>
          <h1>Apparence</h1>
          <p>Cliquez sur la partie de la boutique à modifier.</p>
        </div>
        <Link href="/" target="_blank" className="ap-shop">
          <Store aria-hidden="true" /> Voir la boutique
        </Link>
      </header>

      <div className="ap-layout">
        <section className="ap-window" aria-label="Parties d’une page de la boutique">
          <div className="ap-chrome" aria-hidden="true">
            <i />
            <i />
            <i />
            <span>fgmc</span>
          </div>
          {ZONES.map((zone) => (
            <Link key={zone.id} href={zone.href} className={`ap-zone is-${zone.id}`}>
              <Sketch id={zone.id} />
              <span className="ap-label">
                <zone.icon aria-hidden="true" />
                <span>
                  <strong>{zone.title}</strong>
                  <small>{zone.description}</small>
                </span>
                <ArrowUpRight className="ap-go" aria-hidden="true" />
              </span>
            </Link>
          ))}
        </section>

        <Link href="/admin_ben/apparence/media" className="ap-media">
          <span className="ap-stack" aria-hidden="true">
            <i />
            <i />
            <i>
              <Images />
            </i>
          </span>
          <strong>Médiathèque</strong>
          <small>Images, PDF et autres fichiers utilisés sur la boutique.</small>
          <span className="ap-open">
            Ouvrir <ArrowUpRight aria-hidden="true" />
          </span>
        </Link>
      </div>
    </div>
  );
}
