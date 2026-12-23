"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

const MAX_FAVORITES = 200;

type FavoritesState = {
  /** Product ids, latest first. */
  ids: string[];
  toggle: (productId: string) => void;
};

/** Favorites are kept in the browser, like the cart: no account needed. */
export const useFavoritesStore = create<FavoritesState>()(
  persist(
    (set) => ({
      ids: [],
      toggle: (productId) =>
        set((state) => ({
          ids: state.ids.includes(productId) ? state.ids.filter((id) => id !== productId) : [productId, ...state.ids].slice(0, MAX_FAVORITES),
        })),
    }),
    { name: "fgmc-favorites", version: 1 },
  ),
);

// A heart clicked in another tab shows here too.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === "fgmc-favorites") void useFavoritesStore.persist.rehydrate();
  });
}
