"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import useEmblaCarousel from "embla-carousel-react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { fetchHomeRecommendations, impressionsSent } from "@/components/home/discover-products";
import { OptimizedImage } from "@/components/shared/optimized-image";
import { getImageUrl } from "@/lib/api";
import { featuredProductsQuery } from "@/lib/api/featured-products";
import { RECOMMENDATIONS_SECTION_TITLE } from "@/lib/header-config";
import { rememberRecoAttribution, trackRecoClick, trackRecoImpressions } from "@/lib/reco/events";
import { cn } from "@/lib/utils";

import type { OfferProduct } from "../daily-offers/offers";
import { FeaturedProductCard } from "./featured-product-card";
import { SewingMachine } from "../sewing-machine";

/* -------------------------------------------------------------------------- */
/* Props                                                                      */
/* -------------------------------------------------------------------------- */

export type FeaturedProductsProps = {
  /** Empty = automatic: the selected category name. */
  title: string;
  /** "category": products of a category; "recommendations": the « À découvrir » block. */
  source: "category" | "recommendations";
  /** Empty = all categories. Only used when source is "category". */
  categoryId: string;
  maxProducts: number;
  columns: 2 | 3 | 4 | 5 | 6;
  /** Cards visible at once on a phone (under 640px). */
  mobileColumns: 1 | 2;
  autoplaySeconds: number;
  showDots: boolean;
  showViewAll: boolean;
  viewAllLabel: string;

  /** "cover" fills the whole area (may crop); "contain" shows the entire photo. */
  imageRatio: "1/1" | "5/4" | "4/3";

  accentColor: string;
  buttonColor: string;
  cardRadius: number;
  background: string;
  maxWidth: number;

  /** Optional picture before the first product; it stays in place while the products scroll. Empty = none. */
  imageUrl: string;
  imageAlt: string;
  imageHref: string;
};

/** Shown when no title is typed and no category is selected. */
export const FEATURED_PRODUCTS_FALLBACK_TITLE = "Meilleures ventes";

export const FEATURED_PRODUCTS_DEFAULTS: FeaturedProductsProps = {
  title: "",
  source: "category",
  categoryId: "",
  maxProducts: 12,
  columns: 5,
  mobileColumns: 1,
  autoplaySeconds: 0,
  showDots: true,
  showViewAll: true,
  viewAllLabel: "Voir tout",
  imageRatio: "1/1",
  accentColor: "#d6202e",
  buttonColor: "#153675",
  cardRadius: 4,
  background: "#f2f5fa",
  maxWidth: 1550,
  imageUrl: "",
  imageAlt: "",
  imageHref: "",
};

// Literal class names so Tailwind can see them (same scale as « Offres du jour »).
const MOBILE_CLASS: Record<FeaturedProductsProps["mobileColumns"], string> = {
  1: "basis-[85%] sm:basis-1/2",
  2: "basis-1/2",
};

const COLUMN_CLASS: Record<FeaturedProductsProps["columns"], string> = {
  2: "lg:basis-1/2",
  3: "lg:basis-1/3",
  4: "lg:basis-1/4",
  // Five across needs about 1280px; on smaller desktops it falls back to four.
  5: "lg:basis-1/4 xl:basis-1/5",
  6: "lg:basis-1/4 xl:basis-1/6",
};

// With a picture, it takes the place of one card on desktop: the carousel next to it shows one card less.
const COLUMN_CLASS_WITH_IMAGE: Record<FeaturedProductsProps["columns"], string> = {
  2: "lg:basis-full",
  3: "lg:basis-1/2",
  4: "lg:basis-1/3",
  5: "lg:basis-1/3 xl:basis-1/4",
  6: "lg:basis-1/3 xl:basis-1/5",
};

// The number of cards beside the picture on desktop (same steps as COLUMN_CLASS_WITH_IMAGE).
const FRAME_CARDS_CLASS: Record<FeaturedProductsProps["columns"], string> = {
  2: "lg:[--cards:1]",
  3: "lg:[--cards:2]",
  4: "lg:[--cards:3]",
  5: "lg:[--cards:3] xl:[--cards:4]",
  6: "lg:[--cards:3] xl:[--cards:5]",
};

// The picture is 2:3 and as tall as a card. A card is its square photo plus about 246px of text,
// so the width follows from the row's width alone. Never measure the cards: their height depends on it.
const FRAME_WIDTH_CLASS = "lg:w-[calc((200%/var(--cards)+460px)/(3+2/var(--cards)))]";

const INK = "#0f1f45";
const STITCH = "#b4c2dc";
const LINE = "#d5deee";

/* -------------------------------------------------------------------------- */
/* Block                                                                      */
/* -------------------------------------------------------------------------- */

export function FeaturedProducts(props: Partial<FeaturedProductsProps> & { isEditing?: boolean }) {
  const merged = { ...FEATURED_PRODUCTS_DEFAULTS, ...props };
  const {
    source,
    categoryId,
    maxProducts,
    columns,
    mobileColumns,
    autoplaySeconds,
    showDots,
    showViewAll,
    viewAllLabel,
    imageRatio,
    accentColor,
    buttonColor,
    cardRadius,
    background,
    maxWidth,
    imageUrl,
    imageAlt,
    imageHref,
  } = merged;
  const image = imageUrl ? getImageUrl(imageUrl) : "";
  const slideClass = cn(MOBILE_CLASS[mobileColumns], image ? COLUMN_CLASS_WITH_IMAGE[columns] : COLUMN_CLASS[columns]);
  const isEditing = Boolean(props.isEditing);
  const isRecommendations = source === "recommendations";

  // One request with just what the cards show. On the home page the server already made it (see app/page.tsx).
  const productsQuery = useQuery({
    ...featuredProductsQuery(categoryId, maxProducts),
    enabled: !isRecommendations,
  });

  // « À découvrir »: one personalised call per display, same rules as the home block.
  const recoQuery = useQuery({
    queryKey: ["home-reco"],
    queryFn: fetchHomeRecommendations,
    enabled: isRecommendations,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const requestId = isRecommendations ? (recoQuery.data?.requestId ?? null) : null;
  const recoItems = useMemo(
    () => (isRecommendations && recoQuery.data?.show ? recoQuery.data.products : []),
    [isRecommendations, recoQuery.data],
  );
  const products = useMemo(
    () =>
      isRecommendations
        ? recoItems.map((item) => item.product)
        : (productsQuery.data?.data ?? []),
    [isRecommendations, recoItems, productsQuery.data],
  );
  const isLoading = isRecommendations ? recoQuery.isLoading : productsQuery.isLoading;
  const positionById = useMemo(
    () => new Map(recoItems.map((item) => [item.product.id, item.position])),
    [recoItems],
  );
  const category = productsQuery.data?.category;
  const viewAllHref = category?.slug ? `/${category.slug}` : "/categorie-produit";

  // A block saved while the title was inline-editable can hold a non-string value.
  const typedTitle = typeof merged.title === "string" ? merged.title.trim() : "";
  // « Meilleures ventes » was the old default: it follows the category too.
  const isAutoTitle = typedTitle === "" || typedTitle === FEATURED_PRODUCTS_FALLBACK_TITLE;
  const title = isAutoTitle
    ? isRecommendations
      ? RECOMMENDATIONS_SECTION_TITLE
      : category?.title || FEATURED_PRODUCTS_FALLBACK_TITLE
    : typedTitle;

  // Impressions are reported once per request, when half of the block is visible.
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const section = sectionRef.current;
    if (isEditing || !requestId || recoItems.length === 0 || !section) return;
    if (impressionsSent.has(requestId) || typeof IntersectionObserver === "undefined") return;
    const tracked = recoItems.map((item) => ({ productId: item.product.id, position: item.position }));
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.intersectionRatio >= 0.5)) return;
        observer.disconnect();
        if (impressionsSent.has(requestId)) return;
        impressionsSent.add(requestId);
        trackRecoImpressions(requestId, tracked);
      },
      { threshold: 0.5 },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, [isEditing, requestId, recoItems]);

  // Capture phase: the attribution exists before addItem() and before the link navigation.
  const handleRecoClickCapture = (event: MouseEvent<HTMLDivElement>, productId: string) => {
    const position = positionById.get(productId);
    if (isEditing || !requestId || position === undefined) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest("a")) trackRecoClick(requestId, productId, position);
    else if (target.closest("button")) rememberRecoAttribution(requestId, productId, position);
  };

  const [emblaRef, emblaApi] = useEmblaCarousel({ align: "start", containScroll: "trimSnaps" });
  const [nav, setNav] = useState({ snaps: 0, selected: 0, canPrev: false, canNext: false });
  // The sewing machine swings while it travels to the new page.
  const [machineMoving, setMachineMoving] = useState(false);
  useEffect(() => {
    if (nav.snaps === 0) return;
    setMachineMoving(true);
    const timer = window.setTimeout(() => setMachineMoving(false), 600);
    return () => window.clearTimeout(timer);
  }, [nav.selected, nav.snaps]);

  const syncNav = useCallback(() => {
    if (!emblaApi) return;
    setNav({
      snaps: emblaApi.scrollSnapList().length,
      selected: emblaApi.selectedScrollSnap(),
      canPrev: emblaApi.canScrollPrev(),
      canNext: emblaApi.canScrollNext(),
    });
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi) return;
    const frame = window.requestAnimationFrame(syncNav);
    emblaApi.on("select", syncNav).on("reInit", syncNav);
    return () => {
      window.cancelAnimationFrame(frame);
      emblaApi.off("select", syncNav).off("reInit", syncNav);
    };
  }, [emblaApi, syncNav, products.length, columns, image]);

  // Optional autoplay (never when the visitor prefers reduced motion).
  useEffect(() => {
    if (!emblaApi || autoplaySeconds <= 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      if (emblaApi.canScrollNext()) emblaApi.scrollNext();
      else emblaApi.scrollTo(0);
    }, autoplaySeconds * 1000);
    return () => window.clearInterval(timer);
  }, [emblaApi, autoplaySeconds]);

  // Nothing to show: stay invisible on the storefront, but explain it in the editor.
  if (!isLoading && products.length === 0) {
    return isEditing ? (
      <section className="px-4 py-8 sm:px-6" style={{ background }}>
        <p
          className="mx-auto border-2 border-dashed bg-white/70 px-6 py-10 text-center text-sm"
          style={{ maxWidth, borderColor: STITCH, color: INK }}>
          {isRecommendations ? `« ${title} » : aucune recommandation à afficher pour le moment.` : `« ${title} » : aucun produit publié dans cette catégorie.`}
        </p>
      </section>
    ) : null;
  }

  const guardClick = (event: React.MouseEvent) => {
    if (isEditing) event.preventDefault();
  };

  return (
    <section
      ref={sectionRef}
      className="px-4 py-9 sm:px-6 lg:py-12"
      style={{ background: background || undefined, color: INK }}
      aria-labelledby="featured-products-title">
      <div className="mx-auto" style={{ maxWidth }}>
        {/* Header: the title runs into a stitched seam that ends at the arrows. */}
        <div className="mb-6 sm:mb-7">
          <div className="flex items-center gap-4">
            {/* Type styles sit on the inner span: the global Polaris stylesheet is
                unlayered and would override Tailwind's size and weight on a bare <h2>. */}
            <h2 id="featured-products-title" className="shrink-0">
              <span className="block text-3xl font-semibold leading-none tracking-tight sm:text-4xl">{title}</span>
            </h2>
            <span
              className="h-0 min-w-6 flex-1 border-t-2 border-dashed"
              style={{ borderColor: STITCH }}
              aria-hidden="true"
            />
            {/* Touch screens swipe, so the arrows only show from tablet size up. */}
            <div className="hidden shrink-0 items-center gap-2 sm:flex">
              <CarouselButton direction="prev" disabled={!nav.canPrev} onClick={() => emblaApi?.scrollPrev()} color={buttonColor} />
              <CarouselButton direction="next" disabled={!nav.canNext} onClick={() => emblaApi?.scrollNext()} color={buttonColor} />
            </div>
            {/* On a phone « Voir tout » sits next to the title (the arrows are hidden there). */}
            {showViewAll && !isRecommendations ? (
              <Link
                href={viewAllHref}
                onClick={guardClick}
                className="inline-flex shrink-0 cursor-pointer items-center whitespace-nowrap text-base font-medium underline decoration-2 underline-offset-[6px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 sm:hidden"
                style={{ color: buttonColor }}>
                {viewAllLabel || "Voir tout"}
              </Link>
            ) : null}
          </div>
        </div>

        <div className={cn(image && "flex flex-col gap-4 lg:flex-row")}>
        {/* Not shown on phones. Above the products on a tablet; on desktop it takes the height of the cards without stretching them. */}
        {image ? (
          <div
            className={cn("relative hidden shrink-0 overflow-hidden border bg-white sm:mx-auto sm:block sm:aspect-[2/3] sm:w-80 lg:mx-0 lg:mb-1 lg:aspect-auto", FRAME_WIDTH_CLASS, FRAME_CARDS_CLASS[columns])}
            style={{ borderColor: LINE, borderRadius: cardRadius }}>
            {/* Goes to the block's category, unless another link was typed in the builder. */}
            <Link
              href={imageHref?.trim() || viewAllHref}
              onClick={guardClick}
              aria-label={imageAlt || title}
              className="absolute inset-0 block cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px]">
              <OptimizedImage src={image} alt={imageAlt} fill sizes="(min-width: 1024px) 340px, 320px" className="object-cover" />
            </Link>
          </div>
        ) : null}

        {/* Carousel */}
        <div
          ref={emblaRef}
          className="-mx-1 min-w-0 flex-1 overflow-hidden px-1 pb-1"
          role="region"
          aria-roledescription="carousel"
          aria-label={title}>
          <div className="-ml-4 flex">
            {isLoading
              ? [0, 1, 2, 3].map((item) => (
                  <div key={item} className={cn("min-w-0 shrink-0 grow-0 pl-4", slideClass)}>
                    <div className="h-[460px] animate-pulse border bg-white" style={{ borderColor: LINE, borderRadius: cardRadius }} />
                  </div>
                ))
              : products.map((product) => (
                  <div
                    key={product.id}
                    className={cn("flex min-w-0 shrink-0 grow-0 pl-4", slideClass)}
                    role="group"
                    aria-roledescription="slide"
                    aria-label={product.title}
                    onClickCapture={isRecommendations ? (event) => handleRecoClickCapture(event, product.id) : undefined}>
                    <FeaturedProductCard
                      product={product as OfferProduct}
                      style={{ accentColor, buttonColor, cardRadius, imageRatio }}
                      isEditing={isEditing}
                      onLinkClick={guardClick}
                    />
                  </div>
                ))}
          </div>
        </div>
        </div>

        {/* Footer: stitched page markers + link */}
        {(showDots && nav.snaps > 1) || (showViewAll && !isRecommendations) ? (
          <div className={cn("mt-12 flex items-center justify-between gap-4", !(showDots && nav.snaps > 1) && "max-sm:hidden")}>
            <div className="relative flex items-center" role="group" aria-label="Pages du carrousel">
              {showDots && nav.snaps > 1 ? (
                <div className="absolute left-0 top-1/2 h-0">
                  <SewingMachine index={nav.selected} moving={machineMoving} color={buttonColor} threadColor={accentColor} />
                </div>
              ) : null}
              {showDots && nav.snaps > 1
                ? Array.from({ length: nav.snaps }).map((_, index) => (
                    <button
                      key={index}
                      type="button"
                      onClick={() => emblaApi?.scrollTo(index)}
                      aria-label={`Aller à la page ${index + 1}`}
                      aria-current={index === nav.selected}
                      className="group grid h-8 w-8 cursor-pointer place-items-center focus-visible:outline-none">
                      {/* Blue at the start; stitches the machine has left behind turn red; the ones ahead stay light. */}
                      <span
                        className="block h-1 rounded-full transition-all duration-200 group-focus-visible:ring-2 group-focus-visible:ring-offset-2 motion-reduce:transition-none"
                        style={{ width: 10, background: index < nav.selected ? accentColor : index === nav.selected ? buttonColor : STITCH }}
                      />
                    </button>
                  ))
                : null}
            </div>
            {showViewAll && !isRecommendations ? (
              <Link
                href={viewAllHref}
                onClick={guardClick}
                className="hidden min-h-11 cursor-pointer items-center text-base font-medium underline sm:inline-flex decoration-2 underline-offset-[6px] transition-opacity duration-200 hover:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                style={{ color: buttonColor }}>
                {viewAllLabel || "Voir tout"}
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function CarouselButton({
  direction,
  disabled,
  onClick,
  color,
}: {
  direction: "prev" | "next";
  disabled: boolean;
  onClick: () => void;
  color: string;
}) {
  const Icon = direction === "prev" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={direction === "prev" ? "Produits précédents" : "Produits suivants"}
      // The colour comes from a CSS variable so hover can swap it: navy arrow on white, white on navy.
      className="grid size-11 cursor-pointer place-items-center rounded border-2 border-[color:var(--btn)] bg-white text-[color:var(--btn)] transition-colors duration-200 hover:bg-[var(--btn)] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-white disabled:hover:text-[color:var(--btn)]"
      style={{ ["--btn" as string]: color }}>
      <Icon className="size-5" aria-hidden="true" />
    </button>
  );
}
