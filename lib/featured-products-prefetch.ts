import { dehydrate, QueryClient } from "@tanstack/react-query";
import type { Data } from "@puckeditor/core";

import { featuredProductsQuery } from "@/lib/api/featured-products";

/** A block saved without a maximum shows this many (FEATURED_PRODUCTS_DEFAULTS, which is a client module). */
const DEFAULT_MAX_PRODUCTS = 12;
/** A slow backend must not hold the whole page: past this, the block loads in the browser as a fallback. */
const TIMEOUT_MS = 3000;

type BlockProps = { source?: string; categoryId?: string; maxProducts?: number };

/** Every « Produits en vedette » block of the page, at any depth (containers, grids). */
function featuredBlocks(node: unknown, found: BlockProps[] = []): BlockProps[] {
  if (!node || typeof node !== "object") return found;
  const record = node as Record<string, unknown>;
  if (record.type === "FeaturedProducts") found.push((record.props ?? {}) as BlockProps);
  for (const value of Object.values(record)) featuredBlocks(value, found);
  return found;
}

/** Fetches the products of the page's blocks on the server, to be sent along with the page. */
export async function prefetchFeaturedProducts(data: Data) {
  const queryClient = new QueryClient();
  await Promise.all(
    featuredBlocks(data)
      .filter((props) => props.source !== "recommendations")
      .map((props) =>
        queryClient.prefetchQuery(featuredProductsQuery(props.categoryId ?? "", props.maxProducts ?? DEFAULT_MAX_PRODUCTS, TIMEOUT_MS)),
      ),
  );
  return dehydrate(queryClient);
}
