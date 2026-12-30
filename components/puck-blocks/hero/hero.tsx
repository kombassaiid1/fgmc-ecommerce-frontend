/* eslint-disable @next/next/no-img-element */
"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";

import { getImageUrl } from "@/lib/api";
import { categoryMenuQuery, type MenuCategory } from "@/lib/api/category-menu";
import { cn } from "@/lib/utils";

import { normalizeSelection, type CategorySelection } from "../category-selection";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type HeroCustomSlide = {
  imageUrl: string;
  altText: string;
  href: string;
};

export type HeroProps = {
  slides: HeroCustomSlide[];
  /** Two images shown side by side under the slider. */
  promoImages: HeroCustomSlide[];
  autoplaySeconds: number;
  showArrows: boolean;
  showDots: boolean;

  showPanels: boolean;
  /** Also show the two category panels on the category and product pages. */
  showOnCatalogPages: boolean;
  leftTitle: string;
  leftFooter: string;
  rightTitle: string;
  /** Ordered category ids shown in each panel. Empty = automatic. */
  leftCategoryIds: CategorySelection[];
  rightCategoryIds: CategorySelection[];

  leftColor: string;
  rightColor: string;
  background: string;
  maxWidth: number;
  panelGap: number;
  sliderRadius: number;

  /** Whether the category panels follow the visitor while scrolling. */
  followScroll: FollowMode;
  /** Gap (px) between the top of the screen, or the sticky header, and a pinned panel. */
  followOffset: number;
};

type CategoryNode = MenuCategory & { children: CategoryNode[]; menuImage?: string };
type Slide = { key: string; imageUrl: string; altText: string; href: string };

export const HERO_DEFAULTS: HeroProps = {
  // Starting slides.
  slides: [
    {
      imageUrl: "https://supabase.elbootic.tn/storage/v1/object/public/fgmc/image/1790679411314-MERIOMA 2026-AA.webp",
      altText: "MERIOMA 2026-AA",
      href: "/categorie-produit",
    },
    {
      imageUrl: "https://supabase.elbootic.tn/storage/v1/object/public/fgmc/image/1790679411223-machine-slider-fgmc.webp",
      altText: "Machine slider FGMC",
      href: "/categorie-produit",
    },
    {
      imageUrl: "https://supabase.elbootic.tn/storage/v1/object/public/fgmc/image/1790679411207-zaaraeurope-slider.webp",
      altText: "Zaara Europe slider",
      href: "/categorie-produit",
    },
  ],
  promoImages: [
    {
      imageUrl: "https://supabase.elbootic.tn/storage/v1/object/public/fgmc/image/1790679411314-MERIOMA 2026-AA.webp",
      altText: "MERIOMA 2026-AA",
      href: "/categorie-produit",
    },
    {
      imageUrl: "https://supabase.elbootic.tn/storage/v1/object/public/fgmc/image/1790679411207-zaaraeurope-slider.webp",
      altText: "Zaara Europe",
      href: "/categorie-produit",
    },
  ],
  autoplaySeconds: 6,
  showArrows: true,
  showDots: true,
  showPanels: true,
  showOnCatalogPages: false,
  leftTitle: "",
  leftFooter: "Devis, financement & SAV dédiés aux professionnels.",
  rightTitle: "",
  leftCategoryIds: [],
  rightCategoryIds: [],
  leftColor: "#153675",
  rightColor: "#d6202e",
  background: "#f2f5fa",
  maxWidth: 1550,
  panelGap: 18,
  sliderRadius: 12,
  followScroll: "page",
  followOffset: 16,
};

/* -------------------------------------------------------------------------- */
/* Category helpers                                                           */
/* -------------------------------------------------------------------------- */

function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function buildCategoryTree(categories: MenuCategory[]): CategoryNode[] {
  const nodes = new Map<string, CategoryNode>();
  categories.forEach((category) => nodes.set(category.id, { ...category, children: [] }));
  const roots: CategoryNode[] = [];
  categories.forEach((category) => {
    const node = nodes.get(category.id);
    if (!node) return;
    const parent = category.parentCategoryId ? nodes.get(category.parentCategoryId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  });
  return roots;
}

function flattenCategoryTree(categories: CategoryNode[]): CategoryNode[] {
  return categories.flatMap((category) => [category, ...flattenCategoryTree(category.children)]);
}

export function getAudienceCategories(
  categories: CategoryNode[],
  audience: "professionnels" | "particuliers",
  selection: CategorySelection[],
) {
  const names =
    audience === "professionnels"
      ? ["professionnel", "professionnels", "pro"]
      : ["particulier", "particuliers"];
  const audienceRoot = categories.find(
    (category) =>
      names.includes(normalize(category.title.trim())) || names.includes(normalize(category.slug.trim())),
  );
  if (selection.length === 0) {
    return { audienceRoot, categories: audienceRoot?.children ?? categories };
  }
  // Explicit selection (made in the builder): keep its order, skip deleted ids.
  const all = flattenCategoryTree(categories);
  const chosen = selection.flatMap(({ id, childIds, imageUrl }): CategoryNode[] => {
    const category = all.find((item) => item.id === id);
    if (!category) return [];
    // childIds = which direct sub-categories appear in the hover menu.
    const allowed = childIds === null ? null : new Set(childIds);
    return [
      {
        ...category,
        children: allowed ? category.children.filter((child) => allowed.has(child.id)) : category.children,
        menuImage: imageUrl || undefined,
      },
    ];
  });
  return { audienceRoot, categories: chosen };
}

/* -------------------------------------------------------------------------- */
/* Block                                                                      */
/* -------------------------------------------------------------------------- */

export function Hero(props: Partial<HeroProps> & { isEditing?: boolean }) {
  const {
    slides: customSlides,
    promoImages,
    autoplaySeconds,
    showArrows,
    showDots,
    showPanels,
    leftTitle,
    leftFooter,
    rightTitle,
    leftCategoryIds,
    rightCategoryIds,
    leftColor,
    rightColor,
    background,
    maxWidth,
    panelGap,
    sliderRadius,
    followScroll,
    followOffset,
  } = { ...HERO_DEFAULTS, ...props };
  const isEditing = Boolean(props.isEditing);

  const [activeSlide, setActiveSlide] = useState(0);
  // Mobile: which panel's list is open under the two buttons.
  const [openPanel, setOpenPanel] = useState<"left" | "right" | null>(null);
  // The panels are following the visitor. The mobile list is then an overlay under
  // the pinned buttons; it closes whenever the panels pin or unpin, so it never
  // jumps between "in the page" and "over the page".
  const [panelsPinned, setPanelsPinned] = useState(false);
  const handlePanelsPinned = useCallback((next: boolean) => {
    setPanelsPinned(next);
    setOpenPanel(null);
  }, [setOpenPanel, setPanelsPinned]);

  // On the home page the server already sent this list (see lib/home-prefetch.ts).
  const categoriesQuery = useQuery(categoryMenuQuery);

  const tree = useMemo(() => buildCategoryTree(categoriesQuery.data ?? []), [categoriesQuery.data]);
  const professionals = getAudienceCategories(tree, "professionnels", normalizeSelection(leftCategoryIds));
  const individuals = getAudienceCategories(tree, "particuliers", normalizeSelection(rightCategoryIds));

  const slides: Slide[] = customSlides
    .filter((slide) => slide.imageUrl)
    .map((slide, index) => ({ key: `slide-${index}`, ...slide }));
  const promoList = (promoImages ?? []).filter((promo) => promo.imageUrl).slice(0, 2);

  // Autoplay runs one timer per slide, so the progress thread and the slide change stay in step.
  // It pauses while the visitor hovers or focuses the slider, or after pressing the pause button.
  const [userPaused, setUserPaused] = useState(false);
  const [hoverPaused, setHoverPaused] = useState(false);
  const canAutoplay = slides.length > 1 && autoplaySeconds > 0;
  const running = canAutoplay && !userPaused && !hoverPaused;
  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(
      () => setActiveSlide((value) => (value + 1) % slides.length),
      autoplaySeconds * 1000,
    );
    return () => window.clearTimeout(timer);
  }, [running, activeSlide, slides.length, autoplaySeconds]);

  // Clamp instead of resetting in an effect: keeps the index valid when slides change.
  const current = activeSlide < slides.length ? activeSlide : 0;

  const moveSlide = (step: number) => {
    if (slides.length < 2) return;
    setActiveSlide((value) => (value + step + slides.length) % slides.length);
  };

  // In the editor, links must not navigate away from the canvas.
  const guardClick = (event: React.MouseEvent) => {
    if (isEditing) event.preventDefault();
  };

  return (
    <section
      className="px-4 py-5 sm:px-6 lg:py-6"
      style={{ background: background || undefined }}
      aria-label="Accueil et catégories"
    >
      <div
        className={cn(
          "mx-auto grid",
          // Mobile: the two panels sit side by side above the slider.
          showPanels
            ? "grid-cols-2 lg:grid-cols-[minmax(230px,310px)_minmax(0,1fr)_minmax(230px,310px)]"
            : "grid-cols-1",
        )}
        style={{ maxWidth, gap: panelGap }}
      >
        {showPanels ? (
          <CategoryPanel
            title={leftTitle || professionals.audienceRoot?.title || "Professionnels"}
            href={professionals.audienceRoot ? `/${professionals.audienceRoot.slug}` : "/categorie-produit"}
            color={leftColor}
            categories={professionals.categories}
            className="order-1"
            submenuSide="right"
            footer={leftFooter}
            onOpenSheet={() => setOpenPanel((current) => (current === "left" ? null : "left"))}
            sheetOpen={openPanel === "left"}
            onPinned={handlePanelsPinned}
            onLinkClick={guardClick}
            follow={isEditing ? "none" : followScroll}
            followOffset={followOffset}
          />
        ) : null}

        <div
          className={cn("order-4 flex min-w-0 flex-col lg:order-2", showPanels && "col-span-2 lg:col-span-1")}
          style={{ gap: panelGap }}
        >
        <div
          className="relative aspect-[2092/657] w-full overflow-hidden bg-[#0a224f] shadow-sm"
          style={{ borderRadius: sliderRadius }}
          onMouseEnter={() => setHoverPaused(true)}
          onMouseLeave={() => setHoverPaused(false)}
          onFocus={() => setHoverPaused(true)}
          onBlur={() => setHoverPaused(false)}
        >
          {slides.length > 0 ? (
            <>
              {slides.map((slide, index) => (
                <Link
                  key={slide.key}
                  href={slide.href || "/categorie-produit"}
                  onClick={guardClick}
                  aria-hidden={index !== current}
                  tabIndex={index === current ? 0 : -1}
                  className={cn(
                    "absolute inset-0 transition-opacity duration-500",
                    index === current ? "opacity-100" : "pointer-events-none opacity-0",
                  )}
                >
                  <img
                    width={1046}
                    height={657}
                    src={getImageUrl(slide.imageUrl)}
                    alt={slide.altText || ""}
                    className="h-full w-full object-cover"
                  />
                </Link>
              ))}
              {slides.length > 1 && showArrows ? (
                <>
                  <button
                    type="button"
                    onClick={() => moveSlide(-1)}
                    aria-label="Image précédente"
                    className="absolute left-3 top-1/2 flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[4px] bg-white/90 text-[#0f1f45] shadow-[0_2px_0_rgba(15,31,69,0.25)] transition-colors duration-200 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    <ChevronLeft className="size-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveSlide(1)}
                    aria-label="Image suivante"
                    className="absolute right-3 top-1/2 flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[4px] bg-white/90 text-[#0f1f45] shadow-[0_2px_0_rgba(15,31,69,0.25)] transition-colors duration-200 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    <ChevronRight className="size-5" aria-hidden="true" />
                  </button>
                </>
              ) : null}
              {slides.length > 1 && showDots ? (
                <>
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0f1f45]/60 to-transparent" aria-hidden="true" />
                  {/* One stitch per image: the red thread runs along the current one for as long as the image stays. */}
                  <div className="absolute inset-x-3 bottom-1 flex items-center gap-3 sm:inset-x-4">
                    <div role="group" aria-label="Choisir une image" className="flex min-w-0 max-w-sm flex-1 items-center gap-1.5">
                      {slides.map((slide, index) => (
                        <button
                          key={slide.key}
                          type="button"
                          aria-label={`Afficher l’image ${index + 1} sur ${slides.length}`}
                          aria-current={index === current}
                          onClick={() => setActiveSlide(index)}
                          className="group relative h-11 min-w-0 flex-1 cursor-pointer focus-visible:outline-none"
                        >
                          <span className="absolute inset-x-0 bottom-3.5 h-1 overflow-hidden rounded-full bg-white/45 transition-colors group-hover:bg-white/70 group-focus-visible:ring-2 group-focus-visible:ring-white group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-[#0f1f45]">
                            {index === current ? (
                              <span
                                key={`${current}-${running ? "run" : "still"}`}
                                className={cn("absolute inset-0 origin-left rounded-full bg-[#d6202e]", running && "hero-fill")}
                                style={running ? { animationDuration: `${autoplaySeconds}s` } : undefined}
                              />
                            ) : null}
                          </span>
                        </button>
                      ))}
                    </div>
                    <p className="ml-auto text-sm font-medium tabular-nums text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.5)]" aria-hidden="true">
                      {current + 1} / {slides.length}
                    </p>
                    {canAutoplay ? (
                      <button
                        type="button"
                        onClick={() => setUserPaused((value) => !value)}
                        aria-label={userPaused ? "Reprendre le défilement" : "Mettre le défilement en pause"}
                        className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-[4px] text-white transition-colors duration-200 hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                      >
                        {userPaused ? <Play className="size-4" aria-hidden="true" /> : <Pause className="size-4" aria-hidden="true" />}
                      </button>
                    ) : null}
                  </div>
                </>
              ) : null}
            </>
          ) : (
            <div className="absolute inset-0 flex flex-col justify-end overflow-hidden bg-[linear-gradient(135deg,#0a224f_0%,#153675_58%,#d6202e_160%)] p-7 text-white sm:p-10">
              <div className="absolute -right-10 -top-16 size-64 rounded-full border-[36px] border-white/10" aria-hidden="true" />
              <p className="relative mb-3 text-xs font-bold uppercase tracking-[0.22em] text-white/75">
                France Général Machines à Coudre
              </p>
              <h1 className="relative max-w-xl text-3xl font-bold leading-tight sm:text-5xl">Votre partenaire industriel</h1>
              <p className="relative mt-4 max-w-lg text-sm text-white/80 sm:text-base">Réparation · Vente · Achat · Location</p>
              <Link
                href="/categorie-produit"
                onClick={guardClick}
                className="relative mt-6 inline-flex min-h-11 w-fit items-center rounded-md bg-white px-5 text-sm font-bold text-[#0a224f] transition hover:bg-[#f0f4fa]"
              >
                Découvrir nos produits
              </Link>
            </div>
          )}
        </div>

        {promoList.length > 0 ? (
          <div className="grid grid-cols-2" style={{ gap: panelGap }}>
            {promoList.map((promo, index) => (
              <Link
                key={`promo-${index}`}
                href={promo.href || "/categorie-produit"}
                onClick={guardClick}
                className="group relative block aspect-[1046/657] overflow-hidden bg-[#0a224f] shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#153675]"
                style={{ borderRadius: sliderRadius }}
              >
                <img
                  width={1046}
                  height={657}
                  src={getImageUrl(promo.imageUrl)}
                  alt={promo.altText || ""}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                />
              </Link>
            ))}
          </div>
        ) : null}
        </div>

        {showPanels ? (
          <CategoryPanel
            title={rightTitle || individuals.audienceRoot?.title || "Particuliers"}
            href={individuals.audienceRoot ? `/${individuals.audienceRoot.slug}` : "/categorie-produit"}
            color={rightColor}
            categories={individuals.categories}
            className="order-2 lg:order-3"
            submenuSide="left"
            onOpenSheet={() => setOpenPanel((current) => (current === "right" ? null : "right"))}
            sheetOpen={openPanel === "right"}
            onPinned={handlePanelsPinned}
            onLinkClick={guardClick}
            follow={isEditing ? "none" : followScroll}
            followOffset={followOffset}
          />
        ) : null}

        {showPanels && openPanel ? (
          <MobileDropdown
            key={openPanel}
            pinned={panelsPinned}
            className="order-3 col-span-2 lg:hidden"
            title={
              openPanel === "left"
                ? leftTitle || professionals.audienceRoot?.title || "Professionnels"
                : rightTitle || individuals.audienceRoot?.title || "Particuliers"
            }
            href={
              (openPanel === "left" ? professionals : individuals).audienceRoot
                ? `/${(openPanel === "left" ? professionals : individuals).audienceRoot?.slug}`
                : "/categorie-produit"
            }
            color={openPanel === "left" ? leftColor : rightColor}
            categories={(openPanel === "left" ? professionals : individuals).categories}
            footer={openPanel === "left" ? leftFooter : undefined}
            onLinkClick={guardClick}
            onClose={() => setOpenPanel(null)}
          />
        ) : null}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Category panel                                                             */
/* -------------------------------------------------------------------------- */

/**
 * A submenu opens level with its category. Near the bottom of the screen that would cut its list off,
 * so it is moved up just enough to end inside the window (never above the sticky header).
 */
function keepSubmenuOnScreen(item: HTMLElement) {
  const submenu = item.querySelector<HTMLElement>(":scope > [data-submenu]");
  const win = item.ownerDocument.defaultView;
  if (!submenu || !win) return;
  const margin = 8;
  const header = item.ownerDocument.querySelector("header");
  const headerPosition = header ? win.getComputedStyle(header).position : "";
  const ceiling =
    margin + (header && (headerPosition === "sticky" || headerPosition === "fixed") ? Math.max(0, header.getBoundingClientRect().bottom) : 0);

  submenu.style.top = "0px";
  const rect = submenu.getBoundingClientRect();
  const overflow = rect.bottom - (win.innerHeight - margin);
  const room = rect.top - ceiling;
  if (overflow > 0 && room > 0) submenu.style.top = `-${Math.min(overflow, room)}px`;
}

export function CategoryPanel({
  title,
  href,
  color,
  categories,
  className,
  footer,
  submenuSide,
  onOpenSheet,
  sheetOpen,
  onPinned,
  onLinkClick,
  follow,
  followOffset,
}: {
  title: string;
  href: string;
  color: string;
  categories: CategoryNode[];
  className?: string;
  footer?: string;
  submenuSide: "left" | "right";
  /** Mobile: open this panel's categories in a side sheet. */
  onOpenSheet: () => void;
  /** Mobile: this panel's list is open under the buttons. */
  sheetOpen: boolean;
  /** Called when the panel starts or stops following the visitor. */
  onPinned: (pinned: boolean) => void;
  onLinkClick: (event: React.MouseEvent) => void;
  /** Follow the visitor while scrolling (never in the editor). */
  follow: FollowMode;
  followOffset: number;
}) {
  const cellRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  // The panel opens its menus to the left: its text and arrows are mirrored.
  const mirrored = submenuSide === "left";

  // While the panel follows the visitor it shrinks to its title; the list opens
  // only when the title is clicked.
  const [pinned, setPinned] = useState(false);
  const [open, setOpen] = useState(false);
  const handlePinnedChange = useCallback(
    (next: boolean) => {
      setPinned(next);
      if (!next) setOpen(false);
      onPinned(next);
    },
    [onPinned],
  );
  useFollowScroll(cellRef, panelRef, follow, followOffset, handlePinnedChange);
  const collapsed = pinned && !open;

  // An open list closes on a click elsewhere or on Escape.
  useEffect(() => {
    if (!pinned || !open) return;
    const doc = panelRef.current?.ownerDocument ?? document;
    const onDown = (event: MouseEvent) => {
      if (!panelRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    doc.addEventListener("mousedown", onDown);
    doc.addEventListener("keydown", onKey);
    return () => {
      doc.removeEventListener("mousedown", onDown);
      doc.removeEventListener("keydown", onKey);
    };
  }, [pinned, open]);

  return (
    <div ref={cellRef} className={cn("min-w-0", className)}>
    <aside
      ref={panelRef}
      className={cn(
        "relative z-20 h-fit min-w-0 rounded-[6px] border border-[#d5deee] bg-white hover:z-50 focus-within:z-50",
        pinned && "shadow-lg",
      )}
      aria-label={title}
      style={{ ["--panel" as string]: color }}
    >
      <h2
        className={cn("snow-panel relative overflow-hidden rounded-[6px]", !collapsed && "lg:rounded-b-none lg:rounded-t-[6px]")}
        style={{ background: color }}
        data-mirrored={mirrored ? "" : undefined}
      >
        {/* Mobile: only the title is shown; it opens the list under the buttons. */}
        <button
          type="button"
          onClick={onOpenSheet}
          aria-expanded={sheetOpen}
          className="flex min-h-12 w-full items-center justify-between gap-1 px-3 pb-2 text-left text-base font-semibold text-white transition-colors hover:bg-black/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white sm:min-h-[60px] sm:px-4 sm:text-lg lg:hidden"
        >
          {title}
          <ChevronDown
            className={cn("size-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none", sheetOpen && "rotate-180")}
            aria-hidden="true"
          />
        </button>
        {pinned ? (
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            className={cn("hidden min-h-[60px] w-full cursor-pointer items-center justify-between gap-1 px-4 pb-2 text-lg font-semibold text-white transition-colors hover:bg-black/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white lg:flex", mirrored ? "flex-row-reverse text-right" : "text-left")}
          >
            {title}
            <ChevronDown
              className={cn("size-4 transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")}
              aria-hidden="true"
            />
          </button>
        ) : (
          <Link
            href={href}
            onClick={onLinkClick}
            className={cn(
              "hidden min-h-[60px] items-center justify-between gap-1 px-4 pb-2 text-lg font-semibold text-white transition-colors hover:bg-black/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white lg:flex",
              mirrored && "flex-row-reverse text-right",
            )}
          >
            {title}
            {mirrored ? <ChevronLeft className="size-4" aria-hidden="true" /> : <ChevronRight className="size-4" aria-hidden="true" />}
          </Link>
        )}
        <span aria-hidden="true" className="hero-ruler pointer-events-none absolute inset-x-0 bottom-0 h-2" />
      </h2>
      <ul className={cn("divide-y divide-dashed divide-[#b4c2dc]", collapsed ? "hidden" : "hidden lg:block")} aria-label={`${title} categories`}>
        {categories.map((category) => (
          <li
            key={category.id}
            className="group relative"
            onPointerEnter={(event) => keepSubmenuOnScreen(event.currentTarget)}
            onFocus={(event) => keepSubmenuOnScreen(event.currentTarget)}
          >
            <Link
              href={`/${category.slug}`}
              onClick={onLinkClick}
              aria-haspopup={category.children.length > 0 || category.menuImage ? "true" : undefined}
              className={cn("relative flex min-h-11 items-center justify-between gap-2 px-4 py-2 text-[15px] text-[#0f1f45] transition-colors duration-150 before:absolute before:inset-y-1.5 before:w-[3px] before:origin-center before:scale-y-0 before:rounded-full before:bg-[var(--panel)] before:transition-transform before:duration-200 hover:bg-[#f2f5fa] hover:before:scale-y-100 focus-visible:bg-[#f2f5fa] focus-visible:outline-none focus-visible:before:scale-y-100 motion-reduce:transition-none motion-reduce:before:transition-none", mirrored ? "flex-row-reverse text-right before:right-0" : "before:left-0")}
            >
              <span>{category.title}</span>
              {category.children.length > 0 || category.menuImage ? (
                mirrored ? (
                  <ChevronLeft className="size-4 shrink-0 text-[var(--panel)] transition-transform duration-200 group-hover:-translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
                ) : (
                  <ChevronRight className="size-4 shrink-0 text-[var(--panel)] transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
                )
              ) : null}
            </Link>
            {category.children.length > 0 || category.menuImage ? (
              <div
                data-submenu=""
                className={cn(
                  "invisible absolute top-0 z-50 rounded-[6px] border border-[#d5deee] border-t-[3px] border-t-[var(--panel)] bg-white opacity-0 shadow-xl transition-opacity group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100",
                  category.menuImage ? "w-[min(760px,calc(100vw-2rem))]" : "w-72",
                  submenuSide === "right" ? "left-full" : "right-full",
                )}
              >
                <div className={cn("flex max-h-[min(440px,calc(100dvh-7rem))]", category.menuImage ? "gap-6 p-5" : "p-1")}>
                  <div className={cn("flex min-w-0 flex-1 flex-col", !category.menuImage && "w-full")}>
                    {/* Header: the category itself, with one clear way to open it. */}
                    <div className={cn("flex items-center justify-between gap-4 border-b border-dashed border-[#b4c2dc] pb-3", !category.menuImage && "px-3 pt-3")}>
                      <span className="text-lg font-semibold leading-tight text-[#0f1f45]">{category.title}</span>
                      <Link
                        href={`/${category.slug}`}
                        onClick={onLinkClick}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[var(--panel)] px-3 py-1 text-sm font-semibold text-[var(--panel)] transition-colors hover:bg-[var(--panel)] hover:text-white focus-visible:bg-[var(--panel)] focus-visible:text-white focus-visible:outline-none"
                      >
                        Tout voir
                        <ChevronRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                    {/* Sub-categories: two even columns, scrolling vertically only. */}
                    <ul
                      aria-label={`${category.title} sous-catégories`}
                      className={cn(
                        "mt-2 grid min-h-0 flex-1 content-start gap-x-4 overflow-y-auto overflow-x-hidden overscroll-contain pr-1",
                        category.menuImage ? "sm:grid-cols-2" : "px-2 pb-2",
                      )}
                    >
                      {category.children.map((child) => (
                        <li key={child.id} className="min-w-0">
                          <Link
                            href={`/${child.slug}`}
                            onClick={onLinkClick}
                            className="group/sub relative flex min-h-10 items-center justify-between gap-2 rounded-md px-3 py-2 text-[15px] leading-snug text-[#0f1f45] transition-colors before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:origin-center before:scale-y-0 before:rounded-full before:bg-[var(--panel)] before:transition-transform hover:bg-[#f2f5fa] hover:before:scale-y-100 focus-visible:bg-[#f2f5fa] focus-visible:outline-none focus-visible:before:scale-y-100 motion-reduce:transition-none motion-reduce:before:transition-none"
                          >
                            <span className="min-w-0">{child.title}</span>
                            <ChevronRight className="size-3.5 shrink-0 -translate-x-1 text-[var(--panel)] opacity-0 transition-all group-hover/sub:translate-x-0 group-hover/sub:opacity-100 group-focus-visible/sub:translate-x-0 group-focus-visible/sub:opacity-100 motion-reduce:transition-none" aria-hidden="true" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                  {category.menuImage ? (
                    <Link
                      href={`/${category.slug}`}
                      onClick={onLinkClick}
                      tabIndex={-1}
                      aria-hidden="true"
                      className="relative hidden w-[260px] shrink-0 self-stretch overflow-hidden rounded-lg bg-[#f2f5fa] sm:block"
                    >
                      <img
                        src={getImageUrl(category.menuImage)}
                        alt=""
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    </Link>
                  ) : null}
                </div>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {footer ? (
        <p
          className={cn(
            "border-t border-dashed border-[#b4c2dc] bg-[#f2f5fa] px-4 py-3 text-sm leading-relaxed text-[#5b6b8a]",
            collapsed ? "hidden" : "hidden lg:block",
          )}
        >
          {footer}
        </p>
      ) : null}
    </aside>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Follow-on-scroll for the category panels                                   */
/* -------------------------------------------------------------------------- */

type FollowMode = "none" | "section" | "page";

/**
 * Keeps a panel in view while the page scrolls (desktop and mobile).
 *
 * The panel starts in its normal place, level with the slider. Once its row
 * scrolls up to the top of the screen, it is pinned there, below the
 * storefront's sticky header when there is one. It stays pinned until the end
 * of the hero ("section") or of the whole built page ("page"), where it
 * scrolls away with that end instead of covering what follows.
 */
function useFollowScroll(
  cellRef: React.RefObject<HTMLDivElement | null>,
  panelRef: React.RefObject<HTMLElement | null>,
  mode: FollowMode,
  offset: number,
  onPinnedChange: (pinned: boolean) => void,
) {
  useEffect(() => {
    const cell = cellRef.current;
    const panel = panelRef.current;
    if (!cell || !panel || mode === "none") return;
    const doc = cell.ownerDocument;
    const win = doc.defaultView;
    if (!win) return;

    let pinned = false;
    let fullHeight = 0; // the panel's height when it is not pinned (not collapsed)

    const release = () => {
      if (pinned) {
        pinned = false;
        onPinnedChange(false);
      }
      panel.style.position = "";
      panel.style.top = "";
      panel.style.left = "";
      panel.style.width = "";
      panel.style.zIndex = "";
      cell.style.minHeight = "";
    };

    // Runs straight from the scroll event (no animation-frame delay), so a pinned
    // panel never lags a frame behind the page.
    const update = () => {
      // Sit below the storefront's sticky header, when it has one.
      let top = offset;
      const header = doc.querySelector("header");
      if (header) {
        const position = win.getComputedStyle(header).position;
        if (position === "sticky" || position === "fixed") {
          // Its own offset counts too: it sits under the admin bar when there is one.
          top += header.getBoundingClientRect().height + (Number.parseFloat(win.getComputedStyle(header).top) || 0);
        }
      }

      const cellRect = cell.getBoundingClientRect();
      if (cellRect.top >= top) {
        release();
        return;
      }

      const panelHeight = panel.offsetHeight;
      // End of the stretch the panel may follow the visitor through.
      const boundary =
        mode === "section"
          ? cell.closest("section")
          : (cell.closest("[data-pb-page]") ?? doc.querySelector("footer"));
      let y = top;
      if (boundary) {
        const rect = boundary.getBoundingClientRect();
        const limit = boundary.tagName === "FOOTER" ? rect.top : rect.bottom;
        y = Math.min(top, limit - panelHeight);
      }

      // The first time it pins, remember its full height and tell the panel to
      // collapse to its title. Its row keeps that height, so nothing jumps.
      if (!pinned) {
        fullHeight = panelHeight;
        pinned = true;
        onPinnedChange(true);
      }
      cell.style.minHeight = `${fullHeight}px`;
      panel.style.position = "fixed";
      panel.style.top = `${y}px`;
      panel.style.left = `${cellRect.left}px`;
      panel.style.width = `${cellRect.width}px`;
      panel.style.zIndex = "30";
    };

    update();
    win.addEventListener("scroll", update, { passive: true });
    win.addEventListener("resize", update);
    return () => {
      win.removeEventListener("scroll", update);
      win.removeEventListener("resize", update);
      release();
    };
  }, [cellRef, panelRef, mode, offset, onPinnedChange]);
}

/* -------------------------------------------------------------------------- */
/* Mobile list, opened under the two panel buttons                            */
/* -------------------------------------------------------------------------- */

export function MobileDropdown({
  title,
  href,
  color,
  categories,
  footer,
  pinned,
  className,
  onLinkClick,
  onClose,
}: {
  title: string;
  href: string;
  color: string;
  categories: CategoryNode[];
  footer?: string;
  /** The buttons above are following the visitor, so this list floats under them. */
  pinned: boolean;
  className?: string;
  onLinkClick: (event: React.MouseEvent) => void;
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  // Escape closes it, in the document the block lives in (the editor canvas is an iframe).
  useEffect(() => {
    const doc = rootRef.current?.ownerDocument ?? document;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
    };
    doc.addEventListener("keydown", onKey);
    return () => doc.removeEventListener("keydown", onKey);
  }, []);

  // A tap anywhere else closes it (the other panel's button swaps it instead).
  useEffect(() => {
    const doc = rootRef.current?.ownerDocument ?? document;
    const onDown = (event: Event) => {
      const target = event.target as Element | null;
      if (!target || rootRef.current?.contains(target) || target.closest?.("aside, [data-panel-toggle]")) return;
      closeRef.current();
    };
    doc.addEventListener("pointerdown", onDown);
    return () => doc.removeEventListener("pointerdown", onDown);
  }, []);

  // While the buttons follow the visitor, float the list just under them.
  useEffect(() => {
    const root = rootRef.current;
    const container = root?.parentElement;
    const win = root?.ownerDocument.defaultView;
    if (!root || !container || !win || !pinned) return;

    const reset = () => {
      root.style.position = "";
      root.style.top = "";
      root.style.left = "";
      root.style.width = "";
      root.style.maxHeight = "";
      root.style.zIndex = "";
    };

    const place = () => {
      const panels = Array.from(container.querySelectorAll<HTMLElement>(":scope > div > aside"));
      const bottom = Math.max(0, ...panels.map((panel) => panel.getBoundingClientRect().bottom));
      const rect = container.getBoundingClientRect();
      const top = bottom + 8;
      root.style.position = "fixed";
      root.style.top = `${top}px`;
      root.style.left = `${rect.left}px`;
      root.style.width = `${rect.width}px`;
      root.style.maxHeight = `${Math.max(160, win.innerHeight - top - 12)}px`;
      root.style.zIndex = "30";
    };

    place();
    win.addEventListener("scroll", place, { passive: true });
    win.addEventListener("resize", place);
    return () => {
      win.removeEventListener("scroll", place);
      win.removeEventListener("resize", place);
      reset();
    };
  }, [pinned]);

  const navigate = (event: React.MouseEvent) => {
    onLinkClick(event);
    onClose();
  };

  return (
    <div
      ref={rootRef}
      role="region"
      aria-label={title}
      className={cn(
        "flex flex-col overflow-hidden rounded-[6px] border border-[#d5deee] bg-white shadow-md animate-in fade-in slide-in-from-top-1 duration-150 motion-reduce:animate-none",
        className,
      )}
      style={{ borderTop: `3px solid ${color}` }}
    >
      <ul className="max-h-[65vh] min-h-0 divide-y divide-dashed divide-[#b4c2dc] overflow-y-auto overscroll-contain" aria-label={`${title} categories`}>
        <li>
          <Link
            href={href}
            onClick={navigate}
            className="flex min-h-12 items-center justify-between px-4 py-3 text-[15px] font-semibold text-[#2456b1] transition-colors hover:bg-[#f2f6fc] focus-visible:bg-[#f2f6fc] focus-visible:outline-none"
          >
            Tout voir
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        </li>
        {categories.map((category) => (
          <SheetItem key={category.id} category={category} onNavigate={navigate} />
        ))}
      </ul>

      {footer ? (
        <p className="border-t border-[#e8edf3] bg-[#f6f8fc] px-4 py-3 text-xs leading-relaxed text-[#63748f]">{footer}</p>
      ) : null}
    </div>
  );
}

/** One category in the list; its sub-categories open as an accordion (no hover on touch screens). */
function SheetItem({
  category,
  onNavigate,
}: {
  category: CategoryNode;
  onNavigate: (event: React.MouseEvent) => void;
}) {
  const [open, setOpen] = useState(false);
  const hasChildren = category.children.length > 0;

  return (
    <li>
      <div className="flex items-stretch">
        <Link
          href={`/${category.slug}`}
          onClick={onNavigate}
          className="flex min-h-12 flex-1 items-center px-4 py-3 text-[15px] text-[#12264b] transition-colors hover:bg-[#f2f6fc] hover:text-[#2456b1] focus-visible:bg-[#f2f6fc] focus-visible:outline-none"
        >
          {category.title}
        </Link>
        {hasChildren ? (
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-label={open ? `Replier ${category.title}` : `Déplier ${category.title}`}
            className="flex w-12 shrink-0 items-center justify-center border-l border-[#e8edf3] text-[#687b98] transition-colors hover:bg-[#f2f6fc] focus-visible:bg-[#f2f6fc] focus-visible:outline-none"
          >
            <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {hasChildren && open ? (
        <ul className="border-t border-[#e8edf3] bg-[#f6f8fc]">
          <li>
            <Link
              href={`/${category.slug}`}
              onClick={onNavigate}
              className="block px-6 py-3 text-sm font-semibold text-[#2456b1] focus-visible:outline-none"
            >
              Tout voir
            </Link>
          </li>
          {category.children.map((child) => (
            <li key={child.id}>
              <Link
                href={`/${child.slug}`}
                onClick={onNavigate}
                className="block px-6 py-3 text-sm text-[#12264b] transition-colors hover:bg-white hover:text-[#2456b1] focus-visible:bg-white focus-visible:outline-none"
              >
                {child.title}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}
