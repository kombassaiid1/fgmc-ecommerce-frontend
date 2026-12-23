import type { ProductCardProduct } from "@/components/product-card";
import { apiRequest } from "./http-client";

export const getFavoriteCards = (ids: string[]) =>
  apiRequest<ProductCardProduct[]>({ path: `/products/cards?ids=${ids.map(encodeURIComponent).join(",")}`, method: "GET" });
