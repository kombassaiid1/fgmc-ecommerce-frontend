"use client";

import { useId, useState, type KeyboardEvent, type MouseEvent } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ImageIcon } from "lucide-react";

import { ProductCard } from "@/components/product-card";
import { getImageUrl } from "@/lib/api";
import { getProducts } from "@/lib/api/products";
import { cn } from "@/lib/utils";

import { getOffer, type OfferProduct } from "../daily-offers/offers";

export type ShowcaseTab = {
  label: string;
  /** "newest": latest products · "category": a category, in its « Classer les produits » order · "offers": products on promotion. */
  source: "newest" | "category" | "offers";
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
    { label: "Meilleures ventes", source: "category", categoryId: "" },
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

async function loadTab(tab: ShowcaseTab, count: number): Promise<OfferProduct[]> {
  const base = { page: 1, status: "PUBLIC" as const };
  if (tab.source === "offers") {
    const { data } = await getProducts({ ...base, limit: 100 });
    return (data as OfferProduct[]).filter((product) => getOffer(product)).slice(0, count);
  }
  if (tab.source === "category" && tab.categoryId) {
    const [ranked, all] = await Promise.all([
      getProducts({ ...base, limit: count, categoryId: tab.categoryId, sort: "position" }),
      getProducts({ ...base, limit: count, categoryId: tab.categoryId, includeDescendants: true }),
    ]);
    const seen = new Set(ranked.data.map((product) => product.id));
    return [...ranked.data, ...all.data.filter((product) => !seen.has(product.id))].slice(0, count) as OfferProduct[];
  }
  const { data } = await getProducts({ ...base, limit: count });
  return data as OfferProduct[];
}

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

  const { data: products = [], isLoading, isError } = useQuery({
    queryKey: ["product-showcase", tab.source, tab.source === "category" ? tab.categoryId : "", count],
    queryFn: () => loadTab(tab, count),
    staleTime: 60_000,
  });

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
    <img src={getImageUrl(bannerImage)} alt={bannerAlt} className="size-full object-cover" />
  ) : null;

  return (
    <section className="px-4 py-8 sm:px-6" style={{ background: background || undefined, color: INK }}>
      <div
        className={cn("mx-auto grid gap-5", (banner || isEditing) && (bannerSide === "right" ? "lg:grid-cols-[minmax(0,1fr)_31%]" : "lg:grid-cols-[31%_minmax(0,1fr)]"))}
        style={{ maxWidth }}>
        {banner || isEditing ? (
          // On large screens the picture takes the height of the product grid and never stretches it.
          <div className={cn("relative mx-auto w-full max-w-md overflow-hidden rounded-2xl lg:max-w-none", bannerSide === "right" && "lg:order-2")}>
            {banner ? (
              <div className="lg:absolute lg:inset-0">
                {bannerHref ? (
                  <Link href={bannerHref} onClick={guard} aria-label={bannerAlt || "Voir l’offre"} className="block size-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px]">
                    {banner}
                  </Link>
                ) : (
                  banner
                )}
              </div>
            ) : (
              <div className="grid size-full min-h-64 place-items-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center text-sm" style={{ borderColor: LINE, color: MUTED }}>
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
                {products.map((product) => (
                  <li key={product.id} className="flex">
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
