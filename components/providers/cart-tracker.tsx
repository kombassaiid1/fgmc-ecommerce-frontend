"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { flushCartSync, scheduleCartSync } from "@/lib/cart-tracking";
import { useCartStore } from "@/lib/stores/cart-store";

/** Keeps the shop's copy of the visitor's cart up to date. Renders nothing. */
export function CartTracker() {
  const inBackOffice = usePathname().startsWith("/admin_ben");

  useEffect(() => {
    if (inBackOffice) return;
    const unsubscribe = useCartStore.subscribe((state, previous) => {
      if (state.items !== previous.items) scheduleCartSync();
    });
    // A cart filled during an earlier visit.
    if (Object.keys(useCartStore.getState().items).length) scheduleCartSync();

    window.addEventListener("pagehide", flushCartSync);
    return () => {
      unsubscribe();
      window.removeEventListener("pagehide", flushCartSync);
    };
  }, [inBackOffice]);

  return null;
}
