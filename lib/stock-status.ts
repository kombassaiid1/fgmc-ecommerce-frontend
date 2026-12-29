/** Same values and rules as the backend (src/products/stock-status.ts). */
export const STOCK_STATUS_OPTIONS = [
  { value: "instock", label: "En stock" },
  { value: "outofstock", label: "Rupture de stock" },
  { value: "onbackorder", label: "Sur commande" },
  { value: "preorder", label: "Précommande" },
  { value: "restocking", label: "En réapprovisionnement" },
  { value: "discontinued", label: "Arrêté" },
  { value: "undeliverable", label: "Plus livrable" },
  { value: "nolongermade", label: "Plus fabriquée" },
];

const clean = (value: string | null | undefined) => String(value ?? "").trim().toLowerCase();

export function stockStatusLabel(value: string | null | undefined): string | undefined {
  return STOCK_STATUS_OPTIONS.find((option) => option.value === clean(value))?.label;
}

/** Can never be bought, even with pieces left or orders accepted without stock. */
export function isBlockedStatus(value: string | null | undefined): boolean {
  const status = clean(value);
  return status === "undeliverable" || status === "nolongermade";
}

/** Sold on order: can be bought whatever the quantity. */
export function isOnOrderStatus(value: string | null | undefined): boolean {
  const status = clean(value);
  return status === "onbackorder" || status === "preorder";
}

/** Cannot be bought when no quantity says otherwise. */
export function isUnavailableStatus(value: string | null | undefined): boolean {
  const status = clean(value).replace(/[^a-z]/g, "");
  return status === "outofstock" || status === "restocking" || status === "discontinued" || status === "undeliverable" || status === "nolongermade";
}
