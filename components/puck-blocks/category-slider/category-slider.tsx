/* eslint-disable @next/next/no-img-element */
"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import useEmblaCarousel from "embla-carousel-react";
import { ArrowLeft, ArrowRight } from "lucide-react";

import { getImageUrl } from "@/lib/api";
import { getCategories, type Category } from "@/lib/api/categories";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------- */
/* Props                                                                      */
/* -------------------------------------------------------------------------- */

export type CategorySliderItem = {
  categoryId: string;
  /** Picture in the circle (empty = the category's own image). */
  imageUrl: string;
  /** Circle colour (empty = the next colour of the default palette). */
  color: string;
  /** Name under the circle (empty = the category's name). */
  label: string;
};

export type CategorySliderProps = {
  title: string;
  /** Chosen categories, in order. Empty = the sub-categories of `parentCategoryId`. */
  items: CategorySliderItem[];
  /** Automatic mode: show the children of this category ("" = the main categories). */
  parentCategoryId: string;
  maxCategories: number;
  /** Circles visible at once on a large screen. */
  columns: 6 | 8 | 10;
  /** Circles visible at once on a phone. */
  mobileColumns: 3 | 4;
  circleSize: number;
  imageFit: "contain" | "cover";
  autoplaySeconds: number;
  showArrows: boolean;
  textColor: string;
  background: string;
  maxWidth: number;
};

export const CATEGORY_SLIDER_DEFAULTS: CategorySliderProps = {
  title: "",
  items: [],
  parentCategoryId: "",
  maxCategories: 20,
  columns: 10,
  mobileColumns: 3,
  circleSize: 100,
  imageFit: "contain",
  autoplaySeconds: 0,
  showArrows: true,
  textColor: "#0f1f45",
  background: "#ffffff",
  maxWidth: 1450,
};

/** Circle colours used in turn when a category has none of its own. */
export const CATEGORY_SLIDER_PALETTE = [
  "#0b63f6",
  "#4a0d3a",
  "#7a0a1f",
  "#ff5a1f",
  "#1fb33a",
  "#3a3a3a",
  "#f7df8f",
  "#18d6b4",
  "#7a0a2b",
  "#3cc7f5",
];

// Literal class names so Tailwind can see them.
const MOBILE_CLASS: Record<CategorySliderProps["mobileColumns"], string> = {
  3: "basis-1/3",
  4: "basis-1/4",
};
const COLUMN_CLASS: Record<CategorySliderProps["columns"], string> = {
  6: "sm:basis-1/4 md:basis-1/5 lg:basis-1/6",
  8: "sm:basis-1/4 md:basis-1/6 lg:basis-1/8",
  10: "sm:basis-1/4 md:basis-1/6 lg:basis-1/8 xl:basis-[10%]",
};

const LINE = "#d5deee";

type SlideItem = { key: string; title: string; href: string; image: string; color: string };

/* -------------------------------------------------------------------------- */
/* Block                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * A strip of round category pictures with the category name under each.
 * The categories are picked in the block, or follow the shop's category tree.
 */
export function CategorySlider(props: Partial<CategorySliderProps> & { isEditing?: boolean }) {
  const {
    title,
    items,
    parentCategoryId,
    maxCategories,
    columns,
    mobileColumns,
    circleSize,
    imageFit,
    autoplaySeconds,
    showArrows,
    textColor,
    background,
    maxWidth,
  } = { ...CATEGORY_SLIDER_DEFAULTS, ...props };
  const isEditing = Boolean(props.isEditing);

  const categoriesQuery = useQuery({
    queryKey: ["navbar-categories"],
    queryFn: () => getCategories(),
    staleTime: 60_000,
  });

  const slides = useMemo<SlideItem[]>(() => {
    const all = categoriesQuery.data ?? [];
    const byId = new Map(all.map((category) => [category.id, category]));
    const toSlide = (category: Category, index: number, item?: CategorySliderItem): SlideItem => ({
      key: `${category.id}-${index}`,
      title: item?.label?.trim() || category.title,
      href: `/${category.slug}`,
      image: item?.imageUrl || category.image || "",
      color: item?.color || CATEGORY_SLIDER_PALETTE[index % CATEGORY_SLIDER_PALETTE.length],
    });

    const chosen = (items ?? []).filter((item) => item.categoryId && byId.has(item.categoryId));
    if (chosen.length > 0) {
      return chosen.map((item, index) => toSlide(byId.get(item.categoryId)!, index, item));
    }
    const parent = parentCategoryId || null;
    const rank = (category: Category) => category.position ?? Number.MAX_SAFE_INTEGER;
    return all
      .filter((category) => (category.parentCategoryId ?? null) === parent)
      .sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title, "fr"))
      .slice(0, Math.max(1, maxCategories))
      .map((category, index) => toSlide(category, index));
  }, [categoriesQuery.data, items, parentCategoryId, maxCategories]);

  const isLoading = categoriesQuery.isLoading;

  const [emblaRef, emblaApi] = useEmblaCarousel({ align: "start", slidesToScroll: "auto", duration: 28 });
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const [hoverPaused, setHoverPaused] = useState(false);

  const sync = useCallback(() => {
    if (!emblaApi) return;
    setCanPrev(emblaApi.canScrollPrev());
    setCanNext(emblaApi.canScrollNext());
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi) return;
    const frame = window.requestAnimationFrame(sync);
    emblaApi.on("select", sync).on("reInit", sync);
    return () => {
      window.cancelAnimationFrame(frame);
      emblaApi.off("select", sync).off("reInit", sync);
    };
  }, [emblaApi, sync, slides.length, columns]);

  // Autoplay: never for visitors who prefer reduced motion; stops while the strip is pointed at or focused.
  useEffect(() => {
    if (!emblaApi || autoplaySeconds <= 0 || hoverPaused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      if (emblaApi.canScrollNext()) emblaApi.scrollNext();
      else emblaApi.scrollTo(0);
    }, autoplaySeconds * 1000);
    return () => window.clearInterval(timer);
  }, [emblaApi, autoplaySeconds, hoverPaused]);

  if (!isLoading && slides.length === 0) {
    return isEditing ? (
      <section className="px-4 py-8 sm:px-6" style={{ background }}>
        <p
          className="mx-auto border-2 border-dashed bg-white/70 px-6 py-10 text-center text-sm"
          style={{ maxWidth, borderColor: LINE, color: textColor }}
        >
          Aucune catégorie à afficher. Choisissez des catégories dans le bloc, ou une catégorie parente qui a des sous-catégories.
        </p>
      </section>
    ) : null;
  }

  const guardClick = (event: React.MouseEvent) => {
    if (isEditing) event.preventDefault();
  };
  const size = Math.min(200, Math.max(56, circleSize));
  const arrows = showArrows && (canPrev || canNext);

  return (
    <section
      className="px-4 py-6 sm:px-6 lg:py-8"
      style={{ background: background || undefined, color: textColor }}
      aria-label={title || "Catégories"}
    >
      <div className="mx-auto" style={{ maxWidth }}>
        {title ? (
          <h2 className="mb-6 text-center">
            <span className="block text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{title}</span>
          </h2>
        ) : null}

        <div
          className="flex items-center gap-2 sm:gap-4"
          onMouseEnter={() => setHoverPaused(true)}
          onMouseLeave={() => setHoverPaused(false)}
          onFocus={() => setHoverPaused(true)}
          onBlur={() => setHoverPaused(false)}
        >
          {showArrows ? (
            <ArrowButton
              label="Catégories précédentes"
              disabled={!canPrev}
              hidden={!arrows}
              onClick={() => emblaApi?.scrollPrev()}
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
            </ArrowButton>
          ) : null}

          <div
            ref={emblaRef}
            className="min-w-0 flex-1 overflow-hidden"
            role="region"
            aria-roledescription="carousel"
            aria-label={title || "Catégories"}
          >
            <ul className="flex">
              {isLoading
                ? Array.from({ length: columns }, (_, index) => (
                    <li key={index} className={cn("min-w-0 shrink-0 grow-0 px-2", MOBILE_CLASS[mobileColumns], COLUMN_CLASS[columns])}>
                      <div className="flex flex-col items-center gap-3">
                        <span
                          className="block animate-pulse rounded-full bg-[#eef2f9] motion-reduce:animate-none"
                          style={{ width: size, height: size, maxWidth: "100%" }}
                        />
                        <span className="h-3 w-3/4 animate-pulse rounded bg-[#eef2f9] motion-reduce:animate-none" />
                      </div>
                    </li>
                  ))
                : slides.map((slide) => (
                    <li
                      key={slide.key}
                      className={cn("min-w-0 shrink-0 grow-0 px-2", MOBILE_CLASS[mobileColumns], COLUMN_CLASS[columns])}
                    >
                      <CategoryCircle slide={slide} size={size} imageFit={imageFit} onClick={guardClick} />
                    </li>
                  ))}
            </ul>
          </div>

          {showArrows ? (
            <ArrowButton
              label="Catégories suivantes"
              disabled={!canNext}
              hidden={!arrows}
              onClick={() => emblaApi?.scrollNext()}
            >
              <ArrowRight className="size-4" aria-hidden="true" />
            </ArrowButton>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function ArrowButton({
  label,
  disabled,
  hidden,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  hidden: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      disabled={disabled}
      className={cn(
        "hidden size-11 shrink-0 cursor-pointer place-items-center rounded-full border bg-white text-[#5b6b8a] transition-colors duration-200 hover:bg-[#eef2f9] hover:text-[#153675] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#153675] disabled:cursor-default disabled:opacity-40 disabled:hover:bg-white sm:grid",
        hidden && "sm:invisible",
      )}
      style={{ borderColor: LINE }}
    >
      {children}
    </button>
  );
}

function CategoryCircle({
  slide,
  size,
  imageFit,
  onClick,
}: {
  slide: SlideItem;
  size: number;
  imageFit: CategorySliderProps["imageFit"];
  onClick: (event: React.MouseEvent) => void;
}) {
  const [failed, setFailed] = useState(false);
  const image = slide.image && !failed ? getImageUrl(slide.image) : "";

  return (
    <Link
      href={slide.href}
      onClick={onClick}
      title={slide.title}
      className="group flex flex-col items-center gap-3 rounded-lg py-1 text-center focus-visible:outline-none"
    >
      <span
        className="relative grid aspect-square place-items-center overflow-hidden rounded-full transition-transform duration-300 group-hover:scale-105 group-focus-visible:ring-2 group-focus-visible:ring-[#153675] group-focus-visible:ring-offset-2 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
        style={{ width: size, maxWidth: "100%", background: slide.color }}
      >
        {image ? (
          <img
            src={image}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
            className={cn("h-full w-full", imageFit === "cover" ? "object-cover" : "object-contain p-[12%]")}
          />
        ) : (
          // No picture: the first letter keeps the circle meaningful.
          <span className="text-3xl font-semibold text-white" aria-hidden="true">
            {slide.title.charAt(0).toUpperCase()}
          </span>
        )}
      </span>
      <span className="w-full truncate px-1 text-sm leading-snug transition-colors duration-200 group-hover:text-[#153675] sm:text-[15px]">
        {slide.title}
      </span>
    </Link>
  );
}
