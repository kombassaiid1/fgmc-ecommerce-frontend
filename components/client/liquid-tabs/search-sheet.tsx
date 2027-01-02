"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { Search, X } from "lucide-react";

import { NavbarSearch } from "@/components/client/navbar-search";
import { cn } from "@/lib/utils";

import styles from "./liquid-tab-bar.module.css";

/** Where the drop leaves the bar (`fromY`) and where it comes back to (`backY`), on the screen. */
export type SearchFlight = { from: string; x: number; fromY: number; backY: number; delay: number };

/** The middle of the search field: 14px from the top, 56px high. */
const TOP_Y = 42;
const FLY_MS = 340;
const OPEN_MS = 320;

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const circle = (radius: string, x: number) => `circle(${radius} at ${x}px ${TOP_Y}px)`;
const place = (x: number, y: number, stretch = 1) => `translate(${x - 23}px, ${y - 23}px) scale(${1 / Math.sqrt(stretch)}, ${stretch})`;

/** The search of phones: the drop flies to the top of the screen and opens into it. */
export function SearchSheet({ flight, onNavigate, onClosed }: { flight: SearchFlight; onNavigate: () => void; onClosed: () => void }) {
  const sheet = useRef<HTMLDivElement>(null);
  const drop = useRef<HTMLDivElement>(null);
  const closing = useRef(false);

  useLayoutEffect(() => {
    if (reducedMotion()) return;
    const { x, fromY, delay } = flight;
    const flying = drop.current!.animate(
      [
        { transform: place(x, fromY), opacity: 1 },
        { transform: place(x, (fromY + TOP_Y) / 2, 1.5), opacity: 1, offset: 0.5 },
        { transform: place(x, TOP_Y), opacity: 1 },
      ],
      { delay, duration: FLY_MS, easing: "cubic-bezier(0.45, 0, 0.2, 1)" },
    );
    const opening = sheet.current!.animate([{ clipPath: circle("0px", x) }, { clipPath: circle("23px", x), offset: 0.01 }, { clipPath: circle("150%", x) }], {
      delay: delay + FLY_MS,
      duration: OPEN_MS,
      easing: "cubic-bezier(0.3, 0, 0.2, 1)",
      fill: "backwards",
    });
    return () => {
      flying.cancel();
      opening.cancel();
    };
  }, [flight]);

  // The page behind stays still.
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
    };
  }, []);

  const close = async () => {
    if (closing.current) return;
    closing.current = true;
    (document.activeElement as HTMLElement | null)?.blur();
    if (!reducedMotion()) {
      const { x, backY } = flight;
      await sheet.current!.animate([{ clipPath: circle("150%", x) }, { clipPath: circle("23px", x) }], { duration: 240, easing: "ease-in", fill: "forwards" }).finished;
      sheet.current!.style.visibility = "hidden";
      await drop.current!.animate(
        [
          { transform: place(x, TOP_Y), opacity: 1 },
          { transform: place(x, (backY + TOP_Y) / 2, 1.4), opacity: 1, offset: 0.5 },
          { transform: place(x, backY), opacity: 1 },
        ],
        { duration: 260, easing: "cubic-bezier(0.4, 0, 0.8, 0.6)", fill: "forwards" },
      ).finished;
    }
    onClosed();
  };

  return (
    <div className={cn(styles.overlay, "md:hidden")}>
      <div
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-label="Recherche"
        data-search-sheet
        data-lenis-prevent
        onKeyDown={(event) => {
          if (event.key === "Escape") void close();
        }}
        className={cn(styles.sheet, "fixed inset-0 z-[10002] overflow-y-auto px-3 pt-3.5")}>
        <div className="flex items-center gap-2">
          <NavbarSearch className="min-w-0 flex-1" onNavigate={onNavigate} />
          <button type="button" aria-label="Fermer la recherche" onClick={() => void close()} className={cn(styles.close, "relative z-[10002] grid size-11 shrink-0 cursor-pointer place-items-center rounded-full focus-visible:outline focus-visible:outline-2")}>
            <X size={22} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div ref={drop} aria-hidden="true" className={cn(styles.drop, "pointer-events-none fixed top-0 left-0 z-[10003] grid size-[46px] place-items-center rounded-full opacity-0")}>
        <Search size={24} strokeWidth={2.1} />
      </div>
    </div>
  );
}
