"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { Heart, House, Search, ShoppingCart, UserRound } from "lucide-react";

import { useFavorites } from "@/hooks/use-favorites";
import { useCartStore } from "@/lib/stores/cart-store";
import { cn } from "@/lib/utils";

import { BAR_HALF, BAR_INSET, BAR_Y, FRAME_MS, HEIGHT, jumpPose, launchPose, liquidPath, PEAK_FRAME, PEAK_HEIGHT, REST, SNAP_FRAME, SNAP_HEIGHT } from "./liquid-shape";
import { SearchSheet, type SearchFlight } from "./search-sheet";
import styles from "./liquid-tab-bar.module.css";

const TABS = [
  { label: "Accueil", href: "/", icon: House, matches: (path: string) => path === "/" },
  { label: "Mes favoris", href: "/favoris", icon: Heart, matches: (path: string) => path.startsWith("/favoris") },
  // No address: it opens the search over the page.
  { label: "Rechercher", href: null, icon: Search, matches: () => false },
  {
    label: "Mon compte",
    href: "/mon-compte",
    icon: UserRound,
    matches: (path: string) => path === "/login" || path === "/signup" || path.startsWith("/mon-compte"),
  },
  { label: "Panier", href: "/cart", icon: ShoppingCart, matches: (path: string) => path.startsWith("/cart") },
];
const SEARCH = 2;

/** "launch": the drop leaves and stays away; "land": it falls back into the bar from the top of its jump. */
type Move = "jump" | "launch" | "land";

const subscribeNever = () => () => {};

/** The bottom navigation of the shop on phones: a tapped tab jumps out of the bar as a drop of liquid glass and falls back into its place. */
export function LiquidTabBar() {
  const path = usePathname().replace(/^\/fr(?=\/|$)/, "") || "/";
  const mounted = useSyncExternalStore(subscribeNever, () => true, () => false);
  const cartCount = useCartStore((state) => state.totalItems());
  const favoriteCount = useFavorites().ids.length;

  // The tapped tab moves at once, without waiting for the page to arrive.
  const [tapped, setTapped] = useState<{ index: number; from: string } | null>(null);
  const routeIndex = TABS.findIndex((tab) => tab.matches(path));
  const [search, setSearch] = useState<SearchFlight | null>(null);
  const searching = search?.from === path;
  const active = searching ? SEARCH : tapped && tapped.from === path ? tapped.index : routeIndex;

  const hidden = /^\/(admin_ben|checkout|impersonate)(\/|$)/.test(path);

  const box = useRef<HTMLDivElement>(null);
  const glass = useRef<HTMLDivElement>(null);
  const outlines = useRef<(SVGPathElement | null)[]>([]);
  const icons = useRef<(HTMLSpanElement | null)[]>([]);
  /** Starts the jump of a tab; set once the bar is measured. */
  const jump = useRef<(index: number, move?: Move) => void>(() => {});
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, [hidden]);

  useEffect(() => {
    if (hidden || !width) return;
    const slot = (width - 2 * BAR_INSET - 16) / TABS.length;
    const centers = TABS.map((_, index) => BAR_INSET + 8 + slot * (index + 0.5));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const starts: ({ at: number; move: Move } | null)[] = TABS.map(() => null);
    let frame = 0;

    const draw = (now: number) => {
      const poses = starts.map((start, index) => {
        const seconds = start && Math.max(0, now - start.at) / 1000;
        const pose = start ? (start.move === "launch" ? launchPose : jumpPose)(seconds!) : null;
        if (!pose) starts[index] = null;
        return pose;
      });
      const d = liquidPath(width, poses, centers);
      if (glass.current) glass.current.style.clipPath = `path("${d}")`;
      outlines.current.forEach((outline) => outline?.setAttribute("d", d));
      poses.forEach((pose, index) => {
        const icon = icons.current[index];
        if (!icon) return;
        const { y, bottom, scale } = pose ?? REST;
        icon.style.transform = `translateY(${-y + bottom * 0.4}px) scale(${scale})`;
        icon.style.setProperty("--lift", String(Math.min(1, y / 60)));
      });
    };
    const tick = (now: number) => {
      draw(now);
      frame = starts.some(Boolean) ? requestAnimationFrame(tick) : 0;
    };

    jump.current = (index, move = "jump") => {
      if (reduced) return;
      starts[index] = { at: performance.now() - (move === "land" ? PEAK_FRAME * FRAME_MS : 0), move };
      if (!frame) frame = requestAnimationFrame(tick);
    };
    draw(performance.now());
    return () => {
      cancelAnimationFrame(frame);
      jump.current = () => {};
    };
  }, [width, hidden]);

  // A page opened from the search closes it.
  if (search && !searching) setSearch(null);

  if (hidden) return null;

  const openSearch = () => {
    const rect = box.current!.getBoundingClientRect();
    const barY = rect.top + BAR_Y;
    // At once and not after the animation: phones only open the keyboard during the tap itself.
    flushSync(() => setSearch({ from: path, x: rect.left + rect.width / 2, fromY: barY - SNAP_HEIGHT, backY: barY - PEAK_HEIGHT, delay: SNAP_FRAME * FRAME_MS }));
    document.querySelector<HTMLInputElement>("[data-search-sheet] input[type=search]")?.focus({ preventScroll: true });
    jump.current(SEARCH, "launch");
  };

  const badges = [0, mounted ? favoriteCount : 0, 0, 0, mounted ? cartCount : 0];

  return (
    <>
      {/* Room under the footer, so that the bar covers nothing at the end of a page. */}
      <div aria-hidden="true" data-tab-spacer className="h-[calc(5rem+env(safe-area-inset-bottom))] md:hidden" />
      <nav aria-label="Navigation mobile" className={cn(styles.root, "pointer-events-none fixed inset-x-0 bottom-[env(safe-area-inset-bottom)] z-40 md:hidden")}>
        <div ref={box} className="relative mx-auto w-full max-w-md" style={{ height: HEIGHT }}>
          <svg className={styles.layer} aria-hidden="true">
            <defs>
              {/* Keeps the shadow outside the glass, so that it stays clear. */}
              <mask id="liquid-tabs-outside" maskUnits="userSpaceOnUse" x="-20" y="-20" width={width + 40} height={HEIGHT + 40}>
                <rect x="-20" y="-20" width={width + 40} height={HEIGHT + 40} fill="white" />
                <path ref={(node) => { outlines.current[0] = node; }} fill="black" />
              </mask>
            </defs>
            <g mask="url(#liquid-tabs-outside)">
              <path ref={(node) => { outlines.current[1] = node; }} className={styles.shadow} />
            </g>
          </svg>
          <div ref={glass} className={cn(styles.layer, styles.glass)} style={{ clipPath: "inset(100%)" }}>
            <svg className={styles.layer} aria-hidden="true">
              <path ref={(node) => { outlines.current[2] = node; }} className={styles.glow} />
            </svg>
          </div>
          <svg className={styles.layer} aria-hidden="true">
            <path ref={(node) => { outlines.current[3] = node; }} className={styles.edge} />
          </svg>
          <ul className="absolute flex" style={{ left: BAR_INSET + 8, right: BAR_INSET + 8, top: BAR_Y - BAR_HALF, height: BAR_HALF * 2 }}>
            {TABS.map(({ label, href, icon: Icon }, index) => {
              const content = (
                  <span ref={(node) => { icons.current[index] = node; }} className={cn("relative block", index === SEARCH && searching && "invisible")}>
                    <span aria-hidden="true" className={styles.halo} />
                    <Icon size={22} strokeWidth={index === active ? 2.1 : 1.6} aria-hidden="true" className="relative" />
                    {badges[index] ? (
                      <span className={cn(styles.badge, "absolute -top-1.5 -right-2 grid min-w-4 place-items-center rounded-full px-1 text-[10px] leading-4 font-bold")}>
                        {badges[index]}
                      </span>
                    ) : null}
                  </span>
              );
              const className = cn(styles.tab, "grid h-full w-full cursor-pointer place-items-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-6px]");
              return (
                <li key={label} className="flex-1">
                  {href ? (
                    <Link
                      href={href}
                      aria-label={badges[index] ? `${label}, ${badges[index]}` : label}
                      aria-current={index === active ? "page" : undefined}
                      onClick={() => {
                        setTapped({ index, from: path });
                        jump.current(index);
                      }}
                      className={className}>
                      {content}
                    </Link>
                  ) : (
                    <button type="button" data-search-tab aria-label={label} aria-haspopup="dialog" aria-expanded={searching} aria-current={index === active ? "page" : undefined} onClick={openSearch} className={className}>
                      {content}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </nav>
      {searching ? (
        <SearchSheet
          flight={search}
          onNavigate={() => setSearch(null)}
          onClosed={() => {
            setSearch(null);
            jump.current(SEARCH, "land");
            document.querySelector<HTMLElement>("[data-search-tab]")?.focus({ preventScroll: true });
          }}
        />
      ) : null}
    </>
  );
}
