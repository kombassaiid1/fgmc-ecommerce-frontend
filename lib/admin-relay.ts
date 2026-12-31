/**
 * The areas of the backend whose changes are made by the back office and need the admin's session
 * (see app/api/admin/backend). The first word of the address, without the leading slash.
 */
export const ADMIN_RELAY_ROOTS = ["products", "categories", "attributes", "brands", "terms", "taxes", "coupons", "blog", "header", "color-palette", "seo", "improve-product"];

/** Areas that are also read through the relay: what they list is not for the public (the discount codes). */
const PRIVATE_READ_ROOTS = ["coupons"];

const WRITES = ["POST", "PATCH", "PUT", "DELETE"];

/** The only media action that needs the admin's session: emptying a folder. */
export const isMediaRelayPath = (path: string) => /^\/?media\/folders\/[^/?]+\/children$/.test(path);

/** The address a browser call must use: through the relay for an admin change, straight to the backend otherwise. */
export function relayedPath(method: string | undefined, path: string): string | null {
  const verb = (method ?? "GET").toUpperCase();
  if (typeof window === "undefined") return null;
  const root = path.replace(/^\/+/, "").split(/[/?]/)[0];
  if (verb === "DELETE" && isMediaRelayPath(path)) return `/frontend-api/admin/backend/${path.replace(/^\/+/, "")}`;
  if (!ADMIN_RELAY_ROOTS.includes(root)) return null;
  // Reading goes direct, except for the areas whose lists need the admin's session.
  const privateRead = PRIVATE_READ_ROOTS.includes(root) || /^\/?products\/(creators\?|[^/?]+\/(history|admin)$)/.test(path);
  if (!WRITES.includes(verb) && !(verb === "GET" && privateRead)) return null;
  // The storefront's coupon check is public and stays direct.
  if (root === "coupons" && /^\/?coupons\/validate/.test(path)) return null;
  return `/frontend-api/admin/backend/${path.replace(/^\/+/, "")}`;
}
