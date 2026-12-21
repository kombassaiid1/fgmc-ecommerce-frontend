import type { Coupon, CouponInput, CouponType } from "./api/coupons";

/* What the coupon page shows and checks. No React and no network: the same rules the server applies
   (see the backend's coupon-rules.ts) are repeated here only to tell the administrator early. */

export type CouponStatus = "active" | "scheduled" | "expired" | "exhausted" | "disabled";

export const STATUS_LABELS: Record<CouponStatus, string> = {
  active: "Actif",
  scheduled: "Programmé",
  expired: "Expiré",
  exhausted: "Épuisé",
  disabled: "Désactivé",
};

/** Where a coupon stands today. A switched-off coupon is "disabled" whatever its dates say. */
export function couponStatus(
  coupon: Pick<Coupon, "isActive" | "validFrom" | "validUntil" | "maxUses" | "usedCount">,
  now: Date = new Date(),
): CouponStatus {
  if (!coupon.isActive) return "disabled";
  if (coupon.validUntil && new Date(coupon.validUntil) < now) return "expired";
  if (coupon.maxUses != null && coupon.usedCount >= coupon.maxUses) return "exhausted";
  if (coupon.validFrom && new Date(coupon.validFrom) > now) return "scheduled";
  return "active";
}

export function countByStatus(coupons: Coupon[], now: Date = new Date()): Record<CouponStatus, number> {
  const counts: Record<CouponStatus, number> = { active: 0, scheduled: 0, expired: 0, exhausted: 0, disabled: 0 };
  for (const coupon of coupons) counts[couponStatus(coupon, now)] += 1;
  return counts;
}

const number3 = (value: number) => value.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const trimmed = (value: number) => value.toLocaleString("fr-FR", { maximumFractionDigits: 3 });

/** An amount in euros, two decimals. */
export function formatMoney(value: number): string {
  return `${number3(value)} €`;
}

/** "-10 %", "-20,00 €" or "Livraison offerte". */
export function formatDiscount(coupon: Pick<Coupon, "discountType" | "discountValue">): string {
  if (coupon.discountType === "FREE_SHIPPING") return "Livraison offerte";
  if (coupon.discountType === "PERCENT") return `-${trimmed(coupon.discountValue)} %`;
  return `-${formatMoney(coupon.discountValue)}`;
}

/** What the stub of a ticket shows in large type: "20 %", "15 €" or "Port offert". */
export function ticketFace(discountType: CouponType, discountValue: number): { big: string; unit: string; caption: string } {
  if (discountType === "FREE_SHIPPING") return { big: "Port", unit: "offert", caption: "livraison" };
  const amount = trimmed(discountValue);
  if (discountType === "PERCENT") return { big: amount, unit: "%", caption: "de remise" };
  return { big: amount, unit: "€", caption: "de remise" };
}

export function formatDate(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function formatValidity(coupon: Pick<Coupon, "validFrom" | "validUntil">): string {
  const from = formatDate(coupon.validFrom);
  const until = formatDate(coupon.validUntil);
  if (from && until) return `Du ${from} au ${until}`;
  if (from) return `À partir du ${from}`;
  if (until) return `Jusqu’au ${until}`;
  return "Sans limite de date";
}

/** Short lines under a coupon in the list: what it asks for. */
export function conditionsOf(coupon: CouponInput): string[] {
  const lines: string[] = [];
  if (coupon.minOrderAmount != null) lines.push(`Dès ${formatMoney(coupon.minOrderAmount)}`);
  if (coupon.minItems != null) lines.push(`${coupon.minItems} article${coupon.minItems > 1 ? "s" : ""} min.`);
  if (coupon.maxDiscountAmount != null) lines.push(`Plafond ${formatMoney(coupon.maxDiscountAmount)}`);
  const scope = coupon.productIds.length + coupon.categoryIds.length + coupon.brandIds.length;
  if (scope > 0) lines.push("Produits ciblés");
  if (coupon.excludedProductIds.length + coupon.excludedCategoryIds.length > 0) lines.push("Exclusions");
  if (coupon.excludeSaleItems) lines.push("Hors promotions");
  if (coupon.firstOrderOnly) lines.push("1ʳᵉ commande");
  if (coupon.allowedEmails.length > 0) lines.push("Clients choisis");
  if (coupon.maxUsesPerCustomer != null) lines.push(`${coupon.maxUsesPerCustomer}×/client`);
  return lines;
}

/* ------------------------------------------------------------------ form */

export type ScopeMode = "all" | "selection";

/** What the form holds: numbers and dates as the administrator typed them. */
export type CouponForm = {
  code: string;
  name: string;
  description: string;
  discountType: CouponType;
  discountValue: string;
  maxDiscountAmount: string;
  minOrderAmount: string;
  minItems: string;
  excludeSaleItems: boolean;
  scopeMode: ScopeMode;
  productIds: string[];
  categoryIds: string[];
  brandIds: string[];
  excludedProductIds: string[];
  excludedCategoryIds: string[];
  firstOrderOnly: boolean;
  maxUsesPerCustomer: string;
  /** One address per line, or separated by commas. */
  allowedEmails: string;
  maxUses: string;
  /** `YYYY-MM-DDTHH:mm`, the value of a datetime-local field. */
  validFrom: string;
  validUntil: string;
  isActive: boolean;
};

export const EMPTY_FORM: CouponForm = {
  code: "",
  name: "",
  description: "",
  discountType: "PERCENT",
  discountValue: "",
  maxDiscountAmount: "",
  minOrderAmount: "",
  minItems: "",
  excludeSaleItems: false,
  scopeMode: "all",
  productIds: [],
  categoryIds: [],
  brandIds: [],
  excludedProductIds: [],
  excludedCategoryIds: [],
  firstOrderOnly: false,
  maxUsesPerCustomer: "",
  allowedEmails: "",
  maxUses: "",
  validFrom: "",
  validUntil: "",
  isActive: true,
};

const two = (value: number) => String(value).padStart(2, "0");

/** An ISO date as the local `YYYY-MM-DDTHH:mm` a datetime-local field wants. */
export function isoToLocalInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}

export function localInputToIso(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** A number typed by a person: "10,5" and "10.5" are the same; empty is null; nonsense is NaN. */
export function parseNumber(text: string): number | null {
  const clean = text.trim().replace(/\s/g, "").replace(",", ".");
  if (clean === "") return null;
  return /^-?\d+(\.\d+)?$/.test(clean) ? Number(clean) : Number.NaN;
}

const toText = (value: number | null) => (value == null ? "" : String(value));

/** The addresses typed in the box, lower-cased, without blanks or repeats. */
export function parseEmails(text: string): string[] {
  return [...new Set(text.split(/[\s,;]+/).map((email) => email.trim().toLowerCase()).filter(Boolean))];
}

export function couponToForm(coupon: Coupon): CouponForm {
  const scoped = coupon.productIds.length + coupon.categoryIds.length + coupon.brandIds.length > 0;
  return {
    code: coupon.code,
    name: coupon.name ?? "",
    description: coupon.description ?? "",
    discountType: coupon.discountType,
    discountValue: coupon.discountType === "FREE_SHIPPING" ? "" : toText(coupon.discountValue),
    maxDiscountAmount: toText(coupon.maxDiscountAmount),
    minOrderAmount: toText(coupon.minOrderAmount),
    minItems: toText(coupon.minItems),
    excludeSaleItems: coupon.excludeSaleItems,
    scopeMode: scoped ? "selection" : "all",
    productIds: [...coupon.productIds],
    categoryIds: [...coupon.categoryIds],
    brandIds: [...coupon.brandIds],
    excludedProductIds: [...coupon.excludedProductIds],
    excludedCategoryIds: [...coupon.excludedCategoryIds],
    firstOrderOnly: coupon.firstOrderOnly,
    maxUsesPerCustomer: toText(coupon.maxUsesPerCustomer),
    allowedEmails: coupon.allowedEmails.join("\n"),
    maxUses: toText(coupon.maxUses),
    validFrom: isoToLocalInput(coupon.validFrom),
    validUntil: isoToLocalInput(coupon.validUntil),
    isActive: coupon.isActive,
  };
}

/** What the server is sent. A free-shipping coupon carries no amount, scope or exclusion: they would mean nothing. */
export function formToInput(form: CouponForm): CouponInput {
  const free = form.discountType === "FREE_SHIPPING";
  const selection = !free && form.scopeMode === "selection";
  return {
    code: form.code.trim().toUpperCase(),
    name: form.name.trim() || null,
    description: form.description.trim() || null,
    discountType: form.discountType,
    discountValue: free ? 0 : (parseNumber(form.discountValue) ?? 0),
    maxDiscountAmount: form.discountType === "PERCENT" ? parseNumber(form.maxDiscountAmount) : null,
    minOrderAmount: parseNumber(form.minOrderAmount),
    minItems: parseNumber(form.minItems),
    maxUses: parseNumber(form.maxUses),
    maxUsesPerCustomer: parseNumber(form.maxUsesPerCustomer),
    validFrom: localInputToIso(form.validFrom),
    validUntil: localInputToIso(form.validUntil),
    isActive: form.isActive,
    firstOrderOnly: form.firstOrderOnly,
    allowedEmails: parseEmails(form.allowedEmails),
    excludeSaleItems: free ? false : form.excludeSaleItems,
    productIds: selection ? form.productIds : [],
    categoryIds: selection ? form.categoryIds : [],
    brandIds: selection ? form.brandIds : [],
    excludedProductIds: free ? [] : form.excludedProductIds,
    excludedCategoryIds: free ? [] : form.excludedCategoryIds,
  };
}

export type FormErrors = Partial<Record<keyof CouponForm, string>>;

const CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{2,39}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** What is wrong with the form, field by field, in words that say how to fix it. Empty when it can be saved. */
export function formErrors(form: CouponForm, options: { codeIsGenerated?: boolean } = {}): FormErrors {
  const errors: FormErrors = {};
  if (!options.codeIsGenerated && !CODE_PATTERN.test(form.code.trim())) {
    errors.code = "3 à 40 caractères : lettres, chiffres, tiret ou souligné.";
  }

  if (form.discountType !== "FREE_SHIPPING") {
    const value = parseNumber(form.discountValue);
    if (value == null || Number.isNaN(value) || value <= 0) {
      errors.discountValue = form.discountType === "PERCENT" ? "Indiquez un pourcentage supérieur à 0." : "Indiquez un montant supérieur à 0.";
    } else if (form.discountType === "PERCENT" && value > 100) {
      errors.discountValue = "Un pourcentage ne peut pas dépasser 100.";
    }
  }
  const cap = parseNumber(form.maxDiscountAmount);
  if (form.discountType === "PERCENT" && cap != null && (Number.isNaN(cap) || cap <= 0)) {
    errors.maxDiscountAmount = "Le plafond doit être supérieur à 0, ou laissé vide.";
  }
  const min = parseNumber(form.minOrderAmount);
  if (min != null && (Number.isNaN(min) || min < 0)) errors.minOrderAmount = "Indiquez un montant positif, ou laissez vide.";

  for (const field of ["minItems", "maxUses", "maxUsesPerCustomer"] as const) {
    const value = parseNumber(form[field]);
    if (value != null && !(Number.isInteger(value) && value >= 1)) errors[field] = "Indiquez un nombre entier d’au moins 1, ou laissez vide.";
  }

  if (form.validFrom && form.validUntil && new Date(form.validUntil) <= new Date(form.validFrom)) {
    errors.validUntil = "La fin doit être après le début.";
  }
  const badEmails = parseEmails(form.allowedEmails).filter((email) => !EMAIL_PATTERN.test(email));
  if (badEmails.length > 0) {
    errors.allowedEmails = `Adresse invalide : ${badEmails.slice(0, 3).join(", ")}${badEmails.length > 3 ? "…" : ""}`;
  }
  if (
    form.discountType !== "FREE_SHIPPING" &&
    form.scopeMode === "selection" &&
    form.productIds.length + form.categoryIds.length + form.brandIds.length === 0
  ) {
    errors.scopeMode = "Choisissez au moins un produit, une catégorie ou une marque.";
  }
  return errors;
}

/* ------------------------------------------------------------- summary */

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/** The coupon as a sentence, so the administrator reads back what they have set. */
export function describeCoupon(form: CouponForm): string {
  const free = form.discountType === "FREE_SHIPPING";
  const value = parseNumber(form.discountValue);
  const parts: string[] = [];

  if (free) {
    parts.push("Livraison offerte");
  } else if (value != null && !Number.isNaN(value) && value > 0) {
    const cap = parseNumber(form.maxDiscountAmount);
    parts.push(
      form.discountType === "PERCENT"
        ? `${trimmed(value)} % de remise${cap != null && cap > 0 ? ` (plafonnée à ${formatMoney(cap)})` : ""}`
        : `${formatMoney(value)} de remise`,
    );
  } else {
    parts.push("Remise à définir");
  }

  if (!free) {
    if (form.scopeMode === "selection") {
      const targets = [
        form.categoryIds.length ? plural(form.categoryIds.length, "catégorie", "catégories") : "",
        form.brandIds.length ? plural(form.brandIds.length, "marque", "marques") : "",
        form.productIds.length ? plural(form.productIds.length, "produit", "produits") : "",
      ].filter(Boolean);
      parts.push(targets.length ? `sur ${targets.join(", ")}` : "sur une sélection à choisir");
    } else {
      parts.push("sur tout le catalogue");
    }
    const excluded = form.excludedProductIds.length + form.excludedCategoryIds.length;
    if (excluded > 0) parts.push(`hors ${plural(excluded, "exclusion", "exclusions")}`);
    if (form.excludeSaleItems) parts.push("hors articles en promotion");
  }

  const min = parseNumber(form.minOrderAmount);
  if (min != null && min > 0) parts.push(`dès ${formatMoney(min)} d’achat`);
  const items = parseNumber(form.minItems);
  if (items != null && items >= 1) parts.push(`à partir de ${plural(items, "article", "articles")}`);

  if (form.firstOrderOnly) parts.push("pour une première commande");
  const emails = parseEmails(form.allowedEmails).length;
  if (emails > 0) parts.push(`réservé à ${plural(emails, "adresse e-mail", "adresses e-mail")}`);
  const perCustomer = parseNumber(form.maxUsesPerCustomer);
  if (perCustomer != null && perCustomer >= 1) parts.push(`${plural(perCustomer, "utilisation", "utilisations")} par client`);
  const uses = parseNumber(form.maxUses);
  if (uses != null && uses >= 1) parts.push(`limité à ${plural(uses, "utilisation", "utilisations")} au total`);

  const from = form.validFrom ? formatDate(localInputToIso(form.validFrom)) : "";
  const until = form.validUntil ? formatDate(localInputToIso(form.validUntil)) : "";
  if (from && until) parts.push(`du ${from} au ${until}`);
  else if (from) parts.push(`à partir du ${from}`);
  else if (until) parts.push(`jusqu’au ${until}`);

  return `${parts.join(", ")}.`;
}

/* ----------------------------------------------------------- generator */

/** No 0/O or 1/I/L: a code read aloud or copied from a screenshot must not be ambiguous (same as the server's). */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function randomIndex(max: number): number {
  const buffer = new Uint32Array(1);
  // Rejection sampling: no bias towards the first characters of the alphabet.
  const limit = Math.floor(0x100000000 / max) * max;
  do {
    globalThis.crypto.getRandomValues(buffer);
  } while (buffer[0] >= limit);
  return buffer[0] % max;
}

/** A random code such as `ETE-7KQ2XM`. `pick` lets a test give a fixed sequence. */
export function generateCode(prefix = "", length = 8, pick: (max: number) => number = randomIndex): string {
  let body = "";
  for (let index = 0; index < length; index += 1) body += ALPHABET[pick(ALPHABET.length)];
  const clean = prefix.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").replace(/-+$/, "");
  return clean ? `${clean}-${body}` : body;
}

/* ----------------------------------------------------------------- csv */

/** A cell, quoted. */
function csvCell(value: string | number): string {
  return `"${String(value).replace(/"/g, '""')}"`;
}

/** Text an administrator typed must never run as a formula in a spreadsheet (`=`, `+`, `-`, `@`). */
function typedText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/**
 * The coupons as a CSV that French spreadsheets open as is: `;` between cells, a byte-order mark for the accents.
 * Amounts keep a point so they stay numbers.
 */
export function couponsToCsv(coupons: Coupon[], now: Date = new Date()): string {
  const header = ["Code", "Nom", "Remise", "Statut", "Utilisations", "Limite", "Commandes", "Remise accordée (€)", "Chiffre d’affaires (€)", "Début", "Fin"];
  const rows = coupons.map((coupon) => [
    typedText(coupon.code),
    typedText(coupon.name ?? ""),
    formatDiscount(coupon).replace(/[\u00a0\u202f]/g, " "),
    STATUS_LABELS[couponStatus(coupon, now)],
    coupon.usedCount,
    coupon.maxUses ?? "",
    coupon.stats.orders,
    coupon.stats.discountTotal.toFixed(3),
    coupon.stats.revenue.toFixed(3),
    formatDate(coupon.validFrom),
    formatDate(coupon.validUntil),
  ]);
  return `\uFEFF${[header, ...rows].map((row) => row.map(csvCell).join(";")).join("\r\n")}\r\n`;
}
