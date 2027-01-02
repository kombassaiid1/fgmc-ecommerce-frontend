import { apiRequest } from "./http-client";
import type { ProductListItem } from "./products";

/** What one « Produits en vedette » block shows: only the fields its cards use. */
export type FeaturedProductsResponse = {
  data: ProductListItem[];
  /** The selected category, for the block's title and link; null when the block covers all categories. */
  category: { title: string; slug: string } | null;
};

/** Shared by the home page (server) and the block (browser), so that the browser reuses what the server fetched. */
export function featuredProductsQuery(categoryId: string, maxProducts: number, timeoutMs?: number, sort?: "bestsellers") {
  const query = new URLSearchParams({ limit: String(Math.min(100, Math.max(1, Math.trunc(maxProducts) || 1))) });
  if (categoryId) query.set("categoryId", categoryId);
  if (sort) query.set("sort", sort);
  return {
    queryKey: ["home-featured-products", "cards", categoryId, query.get("limit"), sort ?? null],
    queryFn: () => apiRequest<FeaturedProductsResponse>({ path: `/products/featured?${query}`, method: "GET", timeoutMs }),
    staleTime: 60_000,
  };
}

/** Home pages saved before « Les plus vendus » existed have this tab set to a category with none chosen. */
export function isBestSellersTab(tab: { label?: string; source?: string; categoryId?: string } | undefined) {
  return tab?.source === "bestsellers" || (tab?.source === "category" && !tab.categoryId && /meilleures ventes/i.test(tab.label ?? ""));
}

/** Shared by « Offres du jour » and the offers tab of the showcase: one request for both. */
export function offerCandidatesQuery(timeoutMs?: number) {
  return {
    queryKey: ["home-featured-products", "offers"],
    queryFn: () => apiRequest<{ data: ProductListItem[] }>({ path: "/products/featured/offers", method: "GET", timeoutMs }),
    staleTime: 60_000,
  };
}
