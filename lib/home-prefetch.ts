import { dehydrate, QueryClient } from "@tanstack/react-query";
import type { Data } from "@puckeditor/core";

import type { Category } from "@/lib/api/categories";
import { CATEGORY_MENU_QUERY_KEY, toCategoryMenu } from "@/lib/api/category-menu";
import { featuredProductsQuery, isBestSellersTab, offerCandidatesQuery } from "@/lib/api/featured-products";
import { getBackendBaseUrl } from "@/lib/backend-url";

/** A block saved without a maximum shows this many (FEATURED_PRODUCTS_DEFAULTS, which is a client module). */
const DEFAULT_MAX_PRODUCTS = 12;
/** A slow backend must not hold the whole page: past this, the block loads in the browser as a fallback. */
const TIMEOUT_MS = 3000;

type BlockProps = { source?: string; categoryId?: string; maxProducts?: number; showPanels?: boolean; columns?: number; rows?: number; tabs?: Array<{ source?: string; categoryId?: string }> };

/** The showcase's size when it was saved without one (PRODUCT_SHOWCASE_DEFAULTS). */
const SHOWCASE_DEFAULTS = { columns: 4, rows: 2 };

/** Every block of one type on the page, at any depth (containers, grids). */
function blocksOfType(node: unknown, type: string, found: BlockProps[] = []): BlockProps[] {
  if (!node || typeof node !== "object") return found;
  const record = node as Record<string, unknown>;
  if (record.type === type) found.push((record.props ?? {}) as BlockProps);
  for (const value of Object.values(record)) blocksOfType(value, type, found);
  return found;
}

/** The category list changes rarely: the server keeps it for a minute instead of asking on every visit. */
async function fetchCategoryMenu() {
  const response = await fetch(`${getBackendBaseUrl()}/categories`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Categories: ${response.status}`);
  return toCategoryMenu((await response.json()) as Category[]);
}

/** Fetches what the page's blocks show (category panels, products) on the server, to be sent along with the page. */
export async function prefetchHomeBlocks(data: Data) {
  const queryClient = new QueryClient();
  const hasPanels = blocksOfType(data, "Hero").some((props) => props.showPanels !== false);
  const offers = () => queryClient.prefetchQuery(offerCandidatesQuery(TIMEOUT_MS));
  const cards = (categoryId: string, count: number, sort?: "bestsellers") => queryClient.prefetchQuery(featuredProductsQuery(categoryId, count, TIMEOUT_MS, sort));

  await Promise.all([
    hasPanels ? queryClient.prefetchQuery({ queryKey: CATEGORY_MENU_QUERY_KEY, queryFn: fetchCategoryMenu }) : null,
    blocksOfType(data, "DailyOffers").length > 0 ? offers() : null,
    // Only the tab open on arrival; the others load when the visitor picks them.
    ...blocksOfType(data, "ProductShowcase").map(({ tabs, columns = SHOWCASE_DEFAULTS.columns, rows = SHOWCASE_DEFAULTS.rows }) => {
      const first = tabs?.[0];
      if (first?.source === "offers") return offers();
      return cards(first?.source === "category" ? (first.categoryId ?? "") : "", columns * rows, isBestSellersTab(first) ? "bestsellers" : undefined);
    }),
    ...blocksOfType(data, "FeaturedProducts")
      .filter((props) => props.source !== "recommendations")
      .map((props) => cards(props.categoryId ?? "", props.maxProducts ?? DEFAULT_MAX_PRODUCTS)),
  ]);
  return dehydrate(queryClient);
}
