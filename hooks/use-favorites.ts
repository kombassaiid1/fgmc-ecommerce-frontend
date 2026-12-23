"use client";

import { useSyncExternalStore } from "react";
import { toast } from "sonner";

import { useFavoritesStore } from "@/lib/stores/favorites-store";

const NONE: string[] = [];
const subscribeToNothing = () => () => {};

/** The favorite ids. Empty on the server and while hydrating, which cannot know what the browser holds. */
export function useFavorites() {
  const mounted = useSyncExternalStore(subscribeToNothing, () => true, () => false);
  const ids = useFavoritesStore((state) => state.ids);
  return { mounted, ids: mounted ? ids : NONE };
}

/** State and action of one product's heart. */
export function useFavorite(productId: string) {
  const { ids } = useFavorites();
  const isFavorite = ids.includes(productId);

  function toggle() {
    useFavoritesStore.getState().toggle(productId);
    toast.success(isFavorite ? "Retiré de vos favoris" : "Ajouté à vos favoris");
  }

  return { isFavorite, toggle };
}
