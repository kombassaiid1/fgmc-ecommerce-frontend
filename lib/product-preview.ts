import { cookies } from "next/headers";

import { ADMIN_TOKEN_COOKIE } from "@/lib/admin-auth";
import { getBackendBaseUrl } from "@/lib/backend-url";
import type { ProductDetailsResponse } from "@/lib/product-details-api";

/**
 * A product the shop does not show (« Hors ligne »), for the admin who is signed in.
 * Null for visitors: the backend checks the session and the right to see products.
 */
export async function fetchProductPreview(slug: string): Promise<ProductDetailsResponse | null> {
  const token = (await cookies()).get(ADMIN_TOKEN_COOKIE)?.value;
  if (!token) return null;
  try {
    const res = await fetch(`${getBackendBaseUrl()}/products/preview/${encodeURIComponent(slug)}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    return res.ok ? ((await res.json()) as ProductDetailsResponse) : null;
  } catch {
    return null;
  }
}
