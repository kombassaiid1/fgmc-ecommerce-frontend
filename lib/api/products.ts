import { relayedPath } from "@/lib/admin-relay";
import { ApiError, apiRequest } from "./http-client";

/** `url` is absent on the storefront for restricted (isPublic === false) files. */
export type ProductAttachment = { name: string; url?: string; size?: number; isPublic?: boolean };

export type ProductListItem = {
  id: string;
  /** Rank in the shop's product list (0 = first); null when not set. */
  position?: number | null;
  title: string;
  slug: string;
  images: string[];
  price: string;
  specificPrices?: SpecificPriceRule[];
  taxRelation?: {
    rate: number;
    name?: string;
  } | null;
  sku: string;
  reference?: string | null;
  qty: string;
  combinaisons?: ProductVariantPayload[];
  stockStatus: string;
  allowBackorders?: string | null;
  sparePartIds?: string[];
  associatedIds?: string[];
  attachments?: ProductAttachment[];
  mainCategoryId?: string | null;
  status: "DRAFT" | "PUBLIC";
  brandId: string;
  brand?: {
    id: string;
    title: string;
    slug: string;
    image: string;
  } | null;
  categories?: Array<{
    categoryId?: string;
    /** Rank of the product inside this category (0 = first); null when not set. */
    position?: number | null;
    category?: {
      id: string;
      title: string;
      slug: string;
    } | null;
  }>;
  createdAt?: string;
  updatedAt?: string;
};

export type ProductDetails = ProductListItem & {
  /** Id of the PrestaShop product this one was imported from, when it was imported. */
  prestashopId?: string | null;
  /** Products that list this one as a spare part / associated (admin only). */
  sparePartOfIds?: string[];
  associatedToIds?: string[];
  description: string;
  shortDescription: string;
  tag: string;
  allowBackorders?: string | null;
  lowStockThreshold?: string | null;
  reference?: string | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  metaKeywords?: string | null;
  taxId?: string | null;
  categories?: Array<{
    categoryId?: string;
    category?: {
      id: string;
      title: string;
      slug: string;
    } | null;
  }>;
  attributes?: Array<{
    attributeId: string;
    termId: string;
  }>;
  combinaisons?: ProductVariantPayload[];
};

export type SpecificPriceRule = {
  id: string;
  currency: string;
  country: string;
  group: string;
  customer: string;
  fromDate: string;
  toDate: string;
  fromQuantity: number;
  leaveInitialPrice: boolean;
  fixedPrice: string;
  discount: string;
  discountType: "amount" | "percent";
  taxIncluded: boolean;
};

export type PaginatedProductsResponse = {
  data: ProductListItem[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
};

export type ProductAttributeTermPayload = {
  attributeId: string;
  termId: string;
};

export type ProductVariantOptionPayload = {
  attributeId: string;
  attributeName: string;
  termId: string;
  termName: string;
};

export type ProductVariantPayload = {
  id?: string;
  sku?: string;
  price?: string;
  qty?: string;
  stockStatus?: string;
  image?: string;
  isActive?: boolean;
  isDefault?: boolean;
  options: ProductVariantOptionPayload[];
};

export type CreateProductPayload = {
  position?: number | null;
  title: string;
  slug: string;
  description: string;
  shortDescription: string;
  images: string[];
  price: string;
  tax?: string;
  taxId?: string;
  buyPriceHT?: string;
  buyPriceTTC?: string;
  sellPriceHT?: string;
  benefit?: string;
  benefitType?: string;
  specificPrices?: SpecificPriceRule[];
  tag: string;
  sku: string;
  qty: string;
  stockStatus: string;
  allowBackorders: string;
  lowStockThreshold: string;
  brandId: string;
  status?: "DRAFT" | "PUBLIC";
  reference?: string | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  metaKeywords?: string | null;
  reviewRating?: number | null;
  reviewCount?: number | null;
  sparePartIds?: string[];
  associatedIds?: string[];
  sparePartOfIds?: string[];
  associatedToIds?: string[];
  attachments?: ProductAttachment[];
  mainCategoryId?: string | null;
  categoryIds?: string[];
  attributeTerms?: ProductAttributeTermPayload[];
  combinaisons?: ProductVariantPayload[];
};

export async function createProduct(payload: CreateProductPayload) {
  return apiRequest({
    path: "/products",
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export type CategoryOrderItem = {
  id: string;
  title: string;
  reference: string;
  image: string | null;
  price: string;
  status: "DRAFT" | "PUBLIC";
  /** Rank in the category (0 = first); null when never ranked. */
  position: number | null;
};

/** Every product of a category in shop order. */
export async function getCategoryOrder(categoryId: string) {
  return apiRequest<{ category: { id: string; title: string }; items: CategoryOrderItem[] }>({
    path: `/products/category-order?categoryId=${encodeURIComponent(categoryId)}`,
    method: "GET",
  });
}

/** Saves the order of a category: the listed products get positions 0, 1, 2... in that order. */
export async function saveCategoryOrder(categoryId: string, productIds: string[]) {
  return apiRequest<{ categoryId: string; saved: number }>({
    path: "/products/category-order",
    method: "PUT",
    body: JSON.stringify({ categoryId, productIds }),
  });
}

/** Sets the rank of a product inside one category (null clears it). */
export async function setProductCategoryPosition(id: string, categoryId: string, position: number | null) {
  return apiRequest({
    path: `/products/${id}/category-position`,
    method: "PATCH",
    body: JSON.stringify({ categoryId, position }),
  });
}

export async function updateProduct(id: string, payload: Partial<CreateProductPayload>) {
  return apiRequest({
    path: `/products/${id}`,
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deleteProduct(id: string): Promise<void> {
  await apiRequest<void>({
    path: `/products/${id}`,
    method: "DELETE",
  });
}

/** Suggestions de la barre de recherche (Elasticsearch côté backend). */
/** Produits dont la photo ressemble à celle envoyée. */
export async function searchProductsByPhoto(photo: Blob) {
  const body = new FormData();
  body.append("photo", photo, "photo.jpg");
  return apiRequest<{ data: ProductListItem[] }>({ path: "/search/image", method: "POST", body, timeoutMs: 30_000 });
}

export async function suggestProducts(
  term: string,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ q: term });
  return apiRequest<{
    data: ProductListItem[];
    meta: { total: number };
    /** Orthographe corrigée, quand la saisie contient une faute. */
    correction?: string | null;
    /** Recherches proposées pour compléter la saisie. */
    completions?: string[];
    categories?: Array<{ slug: string; title: string; parent: string | null }>;
  }>({
    path: `/search/suggest?${query.toString()}`,
    method: "GET",
    signal,
  });
}

export async function getProducts(params?: {
  page?: number;
  limit?: number;
  search?: string;
  /** Part of a reference or SKU. */
  reference?: string;
  categoryId?: string;
  includeDescendants?: boolean;
  status?: "DRAFT" | "PUBLIC";
  /** "position" = by product position, unpositioned last; "added" = last added first (imports by PrestaShop number). */
  sort?: "position" | "added";
}): Promise<PaginatedProductsResponse> {
  const query = new URLSearchParams();
  if (params?.page) {
    query.set("page", String(params.page));
  }
  if (params?.limit) {
    query.set("limit", String(params.limit));
  }
  if (params?.search?.trim()) {
    query.set("search", params.search.trim());
  }
  if (params?.reference?.trim()) {
    query.set("reference", params.reference.trim());
  }
  if (params?.categoryId?.trim()) {
    query.set("categoryId", params.categoryId.trim());
  }
  if (params?.includeDescendants) {
    query.set("includeDescendants", "true");
  }
  if (params?.sort) {
    query.set("sort", params.sort);
  }
  if (params?.status) {
    query.set("status", params.status);
  }

  const qs = query.toString();
  return apiRequest<PaginatedProductsResponse>({
    path: `/products${qs ? `?${qs}` : ""}`,
    method: "GET",
  });
}

/** Who added each product, keyed by product id. Staff only. */
export async function getProductCreators(ids: string[]) {
  return apiRequest<Record<string, string>>({
    path: `/products/creators?ids=${ids.map(encodeURIComponent).join(",")}`,
    method: "GET",
  });
}

export type ProductHistory = {
  createdAt: string;
  createdBy: string | null;
  fromPrestashop: boolean;
  entries: Array<{
    id: string;
    at: string;
    user: string;
    changes: Array<{ field: string; before: string; after: string }> | null;
  }>;
};

/** Who created and changed one product. Staff only. */
export async function getProductHistory(id: string) {
  return apiRequest<ProductHistory>({ path: `/products/${encodeURIComponent(id)}/history`, method: "GET" });
}

/**
 * Mondial Tissus product sheet (.xlsx): the listed products, or every product matching the
 * filters when no id is given. Not through apiRequest, which only reads JSON.
 */
export async function exportMondialTissus(request: {
  ids?: string[];
  search?: string;
  reference?: string;
  categoryId?: string;
  status?: "DRAFT" | "PUBLIC";
}): Promise<Blob> {
  const response = await fetch(relayedPath("POST", "/products/export/mondialtissus")!, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    cache: "no-store",
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new ApiError(payload?.message ?? "L'export a échoué.", response.status);
  }
  return response.blob();
}

export async function getProductById(id: string): Promise<ProductDetails> {
  return apiRequest<ProductDetails>({
    path: `/products/${id}`,
    method: "GET",
  });
}

/** Full product incl. restricted attachment URLs (admin editor only). */
export async function getProductForAdmin(id: string): Promise<ProductDetails> {
  return apiRequest<ProductDetails>({
    path: `/products/${id}/admin`,
    method: "GET",
  });
}
