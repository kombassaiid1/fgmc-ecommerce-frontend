export type ShopCart = {
  id: string;
  number: number;
  clientId: string | null;
  name: string | null;
  email: string | null;
  phone: string | null;
  items: Array<{ id: string; variantId?: string | null; title: string; variantLabel: string | null; image: string | null; quantity: number; unitPrice: number }>;
  itemCount: number;
  total: number;
  orderedAt: string | null;
  orderId: string | null;
  orderReference: string | null;
  carrier: string | null;
  createdAt: string;
  updatedAt: string;
  /** Touched in the last 30 minutes and not ordered. */
  online: boolean;
};

export type ShopCartsPage = {
  data: ShopCart[];
  meta: { page: number; total: number; totalPages: number };
};

export type CartSort = "id" | "order" | "client" | "carrier" | "date" | "online";

export type CartFilters = {
  id: string;
  order: string;
  client: string;
  carrier: string;
  from: string;
  to: string;
  online: "" | "0" | "1";
};

export type CartQuery = CartFilters & { page: number; limit: number; sort: CartSort; dir: "asc" | "desc" };

async function request<T>(path: string, init: RequestInit, fallback: string): Promise<T> {
  const response = await fetch(`/frontend-api/admin/shop-carts${path}`, { cache: "no-store", ...init });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof data?.message === "string" ? data.message : fallback);
  return data as T;
}

export function getShopCarts(query: CartQuery, signal?: AbortSignal) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (String(value).trim()) params.set(key, String(value).trim());
  }
  return request<ShopCartsPage>(`?${params}`, { signal }, "Impossible de charger les paniers.");
}

export function deleteShopCarts(ids: string[]) {
  return request<{ deleted: number }>(
    "/delete",
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) },
    "Suppression impossible.",
  );
}

export type ShopCartDetail = Omit<ShopCart, "items" | "orderReference" | "online"> & {
  items: Array<ShopCart["items"][number] & { reference: string | null; stock: number | null }>;
  client: { id: string; firstName: string; lastName: string; email: string; createdAt: string; orders: number; spent: number; phoneNumber: string | null; addresses: Array<{ id: string; street: string; zipCode: string; City: string; country: string }> } | null;
  order: { id: string; reference: string | null; total: number; createdAt: string } | null;
};

export function getShopCart(id: string, signal?: AbortSignal) {
  return request<ShopCartDetail>(`/${encodeURIComponent(id)}`, { signal }, "Impossible de charger ce panier.");
}

export type CartOrderLine = { id: string; variantId?: string; quantity: number; unitHt?: number };

export type CartOrderDraft = {
  lines: CartOrderLine[];
  couponCode?: string;
  addressId?: string;
  address?: { street: string; zipCode: string; city: string; country: string };
  carrierId?: string;
  freeShipping?: boolean;
};

export type CartOrderQuote = {
  lines: Array<{ id: string; variantId: string | null; variantLabel: string | null; title: string; image: string | null; reference: string | null; stock: number | null; quantity: number; unitHt: number; lineHt: number }>;
  issues: string[];
  couponCode: string | null;
  couponError: string | null;
  countryCode: string | null;
  carrierRequired: boolean;
  carrierId: string | null;
  options: Array<{ carrierId: string; name: string; total: number | null; needsMobile: boolean; unavailable: string | null }>;
  totals: { productsHt: number; discountHt: number; shippingTtc: number; shippingHt: number; taxes: number; totalHt: number; totalTtc: number };
};

export type CartOrderInput = CartOrderDraft & {
  mobile?: string;
  payment: "bank" | "cash" | "card";
  etat: string;
  note?: string;
  sendPaymentLink?: boolean;
  total: number;
};

function post<T>(path: string, body: unknown, fallback: string, signal?: AbortSignal) {
  return request<T>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal }, fallback);
}

export function addCartAddress(id: string, address: NonNullable<CartOrderDraft["address"]>) {
  return post<NonNullable<ShopCartDetail["client"]>["addresses"][number]>(`/${encodeURIComponent(id)}/addresses`, address, "L’adresse n’a pas pu être enregistrée.");
}

export function quoteCartOrder(id: string, draft: CartOrderDraft, signal?: AbortSignal) {
  return post<CartOrderQuote>(`/${encodeURIComponent(id)}/order-quote`, draft, "Impossible de calculer la commande.", signal);
}

export function createCartOrder(id: string, order: CartOrderInput) {
  return post<{ orderId: string; warnings: string[] }>(`/${encodeURIComponent(id)}/order`, order, "La commande n’a pas pu être créée.");
}
