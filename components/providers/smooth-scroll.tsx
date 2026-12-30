"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import Lenis from "lenis";

import "lenis/dist/lenis.css";

/** A window (menu, dialog, photo viewer) has frozen the page behind it. */
function pageIsLocked() {
  return (
    document.body.hasAttribute("data-scroll-locked") ||
    getComputedStyle(document.body).overflowY === "hidden" ||
    getComputedStyle(document.documentElement).overflowY === "hidden"
  );
}

/**
 * Eases mouse-wheel scrolling on the storefront. Touch screens keep their own scrolling, the back office is left
 * alone, and nothing is eased for a visitor who asked their system for reduced motion.
 */
export function SmoothScroll() {
  const isAdmin = usePathname().startsWith("/admin_ben");

  useEffect(() => {
    if (isAdmin) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let lenis: Lenis | null = null;

    const apply = () => {
      lenis?.destroy();
      lenis = reducedMotion.matches
        ? null
        : new Lenis({
            autoRaf: true,
            anchors: true,
            // Lists that scroll on their own (panels, dropdowns) keep doing so.
            allowNestedScroll: true,
            stopInertiaOnNavigate: true,
            virtualScroll: () => !pageIsLocked(),
          });
    };

    apply();
    reducedMotion.addEventListener("change", apply);
    return () => {
      reducedMotion.removeEventListener("change", apply);
      lenis?.destroy();
    };
  }, [isAdmin]);

  return null;
}
