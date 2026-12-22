import { apiRequest } from "./http-client";

export type AlertStatus = "price_drop" | "back_in_stock" | "out_of_stock" | "unavailable" | "following";

export type ProductAlert = {
  productId: string;
  /** The options followed, "" for the product as a whole. */
  variantId: string;
  variantLabel: string | null;
  title: string;
  slug: string;
  categorySlug: string | null;
  image: string | null;
  followedAt: string;
  followedPriceTtc: number;
  priceTtc: number;
  available: boolean;
  status: AlertStatus;
};

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const alertPath = (productId: string, variantId: string) =>
  `/my/alerts/${encodeURIComponent(productId)}${variantId ? `?variant=${encodeURIComponent(variantId)}` : ""}`;

export const getMyAlerts = (token: string) => apiRequest<{ data: ProductAlert[] }>({ path: "/my/alerts", method: "GET", headers: bearer(token) });

export const followProduct = (token: string, productId: string, variantId = "") =>
  apiRequest<{ following: boolean }>({ path: alertPath(productId, variantId), method: "PUT", headers: bearer(token) });

export const unfollowProduct = (token: string, productId: string, variantId = "") =>
  apiRequest<{ following: boolean }>({ path: alertPath(productId, variantId), method: "DELETE", headers: bearer(token) });
