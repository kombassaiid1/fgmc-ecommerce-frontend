"use client";

import { useCallback, useId, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ImageIcon } from "lucide-react";

import { ProductCard } from "@/components/product-card";
import { getImageUrl } from "@/lib/api";
import { featuredProductsQuery, isBestSellersTab, offerCandidatesQuery } from "@/lib/api/featured-products";
import { cn } from "@/lib/utils";

import { getOffer, type OfferProduct } from "../daily-offers/offers";

export type ShowcaseTab = {
  label: string;
  /** "bestsellers": most sold · "newest": latest products · "category": a category, in its « Classer les produits » order · "offers": products on promotion. */
  source: "newest" | "category" | "offers" | "bestsellers";
  categoryId: string;
};

export type ProductShowcaseProps = {
  bannerImage: string;
  bannerAlt: string;
  bannerHref: string;
  bannerSide: "left" | "right";
  tabs: ShowcaseTab[];
  columns: 3 | 4 | 5;
  rows: 1 | 2 | 3;
  accentColor: string;
  background: string;
  maxWidth: number;
};

export const PRODUCT_SHOWCASE_DEFAULTS: ProductShowcaseProps = {
  bannerImage: "",
  bannerAlt: "",
  bannerHref: "",
  bannerSide: "left",
  tabs: [
    { label: "Nouveautés", source: "newest", categoryId: "" },
    { label: "Meilleures ventes", source: "bestsellers", categoryId: "" },
    { label: "Meilleures offres", source: "offers", categoryId: "" },
  ],
  columns: 4,
  rows: 2,
  accentColor: "#d6202e",
  background: "#ffffff",
  maxWidth: 1550,
};

// Literal class names so Tailwind can see them.
const COLUMN_CLASS: Record<ProductShowcaseProps["columns"], string> = {
  3: "md:grid-cols-3",
  4: "md:grid-cols-3 xl:grid-cols-4",
  5: "md:grid-cols-3 xl:grid-cols-5",
};

const INK = "#0f1f45";
const MUTED = "#5b6b8a";
const LINE = "#d5deee";

export function ProductShowcase(props: Partial<ProductShowcaseProps> & { isEditing?: boolean }) {
  const merged = { ...PRODUCT_SHOWCASE_DEFAULTS, ...props };
  const { bannerImage, bannerAlt, bannerHref, bannerSide, columns, rows, accentColor, background, maxWidth } = merged;
  const isEditing = Boolean(props.isEditing);
  const tabs = merged.tabs?.length ? merged.tabs : PRODUCT_SHOWCASE_DEFAULTS.tabs;
  const id = useId();
  const [selected, setSelected] = useState(0);
  const active = Math.min(selected, tabs.length - 1);
  const tab = tabs[active];
  const count = columns * rows;

  // The height of one product card, so that the picture can be as tall as the block's rows, even when a tab fills fewer.
  const [cardHeight, setCardHeight] = useState(0);
  const measureCard = useCallback((node: HTMLLIElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(() => setCardHeight(node.offsetHeight));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  // 61px of tabs above the products, then the rows and the 12px gaps between them.
  const bannerHeight = cardHeight ? 61 + rows * cardHeight + (rows - 1) * 12 : 0;

  // Both requests are light and shared with the other blocks; the first tab's one is made by the server on the home page.
  const isOffers = tab.source === "offers";
  const cardsQuery = useQuery({
    ...featuredProductsQuery(tab.source === "category" ? tab.categoryId : "", count, undefined, isBestSellersTab(tab) ? "bestsellers" : undefined),
    enabled: !isOffers,
  });
  const offersQuery = useQuery({ ...offerCandidatesQuery(), enabled: isOffers });
  const { data, isLoading, isError } = isOffers ? offersQuery : cardsQuery;
  const candidates = (data?.data ?? []) as OfferProduct[];
  const products = isOffers ? candidates.filter((product) => getOffer(product)).slice(0, count) : candidates;

  const guard = (event: MouseEvent) => {
    if (isEditing) event.preventDefault();
  };

  // Arrow keys move between tabs, as screen reader users expect.
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (active + step + tabs.length) % tabs.length;
    setSelected(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  };

  const banner = bannerImage ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={getImageUrl(bannerImage)} alt={bannerAlt} className="block h-auto w-full rounded-2xl object-contain lg:h-[var(--banner-height,44rem)] lg:w-auto lg:max-w-[31vw]" style={bannerHeight ? ({ "--banner-height": `${bannerHeight}px` } as CSSProperties) : undefined} />
  ) : null;

  return (
    <section className="px-4 py-8 sm:px-6" style={{ background: background || undefined, color: INK }}>
      <div
        className={cn("mx-auto grid gap-5", (banner || isEditing) && (bannerSide === "right" ? "lg:grid-cols-[minmax(0,1fr)_auto]" : "lg:grid-cols-[auto_minmax(0,1fr)]"))}
        style={{ maxWidth }}>
        {banner || isEditing ? (
          // The picture is never cropped: on large screens it is as tall as the product rows, and its column takes its width.
          <div className={cn("relative mx-auto w-full max-w-md overflow-hidden rounded-2xl lg:w-auto lg:max-w-none lg:self-start", bannerSide === "right" && "lg:order-2")}>
            {banner ? (
              <div>
                {bannerHref ? (
                  <Link href={bannerHref} onClick={guard} aria-label={bannerAlt || "Voir l’offre"} className="block focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px]">
                    {banner}
                  </Link>
                ) : (
                  banner
                )}
              </div>
            ) : (
              <div className="grid size-full min-h-64 place-items-center lg:w-72 gap-2 rounded-2xl border-2 border-dashed p-6 text-center text-sm" style={{ borderColor: LINE, color: MUTED }}>
                <ImageIcon size={32} aria-hidden="true" />
                Choisissez l’image publicitaire dans le panneau de droite.
              </div>
            )}
          </div>
        ) : null}

        <div className="min-w-0">
          <div role="tablist" aria-label="Sélections de produits" className="mb-4 flex gap-2 overflow-x-auto border-b sm:justify-center sm:gap-4" style={{ borderColor: LINE }}>
            {tabs.map((item, index) => (
              <button
                key={index}
                id={`${id}-tab-${index}`}
                type="button"
                role="tab"
                aria-selected={index === active}
                aria-controls={`${id}-panel`}
                tabIndex={index === active ? 0 : -1}
                onClick={() => setSelected(index)}
                onKeyDown={onKeyDown}
                className="min-h-11 shrink-0 cursor-pointer whitespace-nowrap border-b-2 px-3 text-base font-medium transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px]"
                style={{ borderColor: index === active ? accentColor : "transparent", color: index === active ? accentColor : INK }}>
                {item.label || `Onglet ${index + 1}`}
              </button>
            ))}
          </div>

          <div className="lg:min-h-[34rem]" id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${active}`} aria-busy={isLoading}>
            {isLoading ? (
              <div className={cn("grid grid-cols-2 gap-3", COLUMN_CLASS[columns])}>
                {Array.from({ length: count }).map((_, index) => (
                  <div key={index} className="aspect-[1/2] animate-pulse rounded motion-reduce:animate-none" style={{ background: "#eef2f9" }} />
                ))}
              </div>
            ) : !products.length ? (
              <p className="py-16 text-center text-sm" style={{ color: MUTED }}>
                {isError ? "Les produits n’ont pas pu être chargés." : "Aucun produit à afficher pour le moment."}
              </p>
            ) : (
              <ul className={cn("grid grid-cols-2 gap-3", COLUMN_CLASS[columns])}>
                {products.map((product, index) => (
                  <li key={product.id} ref={index === 0 ? measureCard : undefined} className="flex">
                    <ProductCard product={product} variant="featured" style={{ accentColor }} isEditing={isEditing} onLinkClick={guard} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
