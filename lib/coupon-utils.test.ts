import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Coupon } from "./api/coupons.ts";
import { couponsToPrintHtml } from "./coupon-print.ts";
import { addDays, compareDays, formatLocal, monthGrid, parseLocal } from "./date-time-grid.ts";
import {
  EMPTY_FORM,
  conditionsOf,
  countByStatus,
  couponsToCsv,
  couponStatus,
  couponToForm,
  describeCoupon,
  formErrors,
  formToInput,
  formatDiscount,
  ticketFace,
  formatMoney,
  generateCode,
  isoToLocalInput,
  localInputToIso,
  parseEmails,
  parseNumber,
  type CouponForm,
} from "./coupon-utils.ts";

/** Intl puts non-breaking spaces in numbers: compare what a person reads. */
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");

const coupon = (over: Partial<Coupon> = {}): Coupon => ({
  id: "c1",
  batch: null,
  code: "PROMO",
  name: null,
  description: null,
  discountType: "PERCENT",
  discountValue: 10,
  maxDiscountAmount: null,
  minOrderAmount: null,
  minItems: null,
  maxUses: null,
  maxUsesPerCustomer: null,
  usedCount: 0,
  validFrom: null,
  validUntil: null,
  isActive: true,
  firstOrderOnly: false,
  allowedEmails: [],
  excludeSaleItems: false,
  productIds: [],
  categoryIds: [],
  brandIds: [],
  excludedProductIds: [],
  excludedCategoryIds: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  stats: { orders: 0, discountTotal: 0, revenue: 0 },
  ...over,
});

const form = (over: Partial<CouponForm> = {}): CouponForm => ({ ...EMPTY_FORM, code: "ETE-2026", discountValue: "15", ...over });
const now = new Date("2026-06-15T12:00:00Z");

describe("status", () => {
  it("tells where a coupon stands today", () => {
    assert.equal(couponStatus(coupon(), now), "active");
    assert.equal(couponStatus(coupon({ isActive: false }), now), "disabled");
    assert.equal(couponStatus(coupon({ validFrom: "2026-07-01T00:00:00Z" }), now), "scheduled");
    assert.equal(couponStatus(coupon({ validUntil: "2026-06-01T00:00:00Z" }), now), "expired");
    assert.equal(couponStatus(coupon({ maxUses: 5, usedCount: 5 }), now), "exhausted");
    assert.equal(couponStatus(coupon({ maxUses: 5, usedCount: 4 }), now), "active");
  });

  it("lets a switched-off coupon stay disabled, and an ended one stay expired, whatever else is true", () => {
    assert.equal(couponStatus(coupon({ isActive: false, validUntil: "2026-01-01T00:00:00Z" }), now), "disabled");
    assert.equal(couponStatus(coupon({ validUntil: "2026-01-01T00:00:00Z", maxUses: 1, usedCount: 1 }), now), "expired");
  });

  it("counts each status", () => {
    const counts = countByStatus([coupon(), coupon(), coupon({ isActive: false }), coupon({ validUntil: "2026-01-01T00:00:00Z" })], now);
    assert.deepEqual(counts, { active: 2, scheduled: 0, expired: 1, exhausted: 0, disabled: 1 });
  });
});

describe("how a coupon reads", () => {
  it("formats the discount and the amounts", () => {
    assert.equal(plain(formatMoney(1234.5)), "1 234,50 €");
    assert.equal(plain(formatDiscount({ discountType: "PERCENT", discountValue: 10 })), "-10 %");
    assert.equal(plain(formatDiscount({ discountType: "PERCENT", discountValue: 12.5 })), "-12,5 %");
    assert.equal(plain(formatDiscount({ discountType: "FIXED", discountValue: 20 })), "-20,00 €");
    assert.equal(formatDiscount({ discountType: "FREE_SHIPPING", discountValue: 0 }), "Livraison offerte");
    assert.deepEqual(ticketFace("PERCENT", 12.5), { big: "12,5", unit: "%", caption: "de remise" });
    assert.deepEqual(ticketFace("FIXED", 20), { big: "20", unit: "€", caption: "de remise" });
    assert.equal(ticketFace("FREE_SHIPPING", 0).big, "Port");
  });

  it("lists what a coupon asks for", () => {
    assert.deepEqual(conditionsOf(coupon()), []);
    const strict = conditionsOf(coupon({ minOrderAmount: 100, minItems: 2, firstOrderOnly: true, categoryIds: ["a"], maxUsesPerCustomer: 1, excludeSaleItems: true }));
    assert.deepEqual(strict.map(plain), ["Dès 100,00 €", "2 articles min.", "Produits ciblés", "Hors promotions", "1ʳᵉ commande", "1×/client"]);
  });
});

describe("numbers and dates typed by a person", () => {
  it("accepts a comma or a point, and says nothing for an empty field", () => {
    assert.equal(parseNumber("10,5"), 10.5);
    assert.equal(parseNumber(" 1 000 "), 1000);
    assert.equal(parseNumber(""), null);
    assert.ok(Number.isNaN(parseNumber("abc")));
    assert.ok(Number.isNaN(parseNumber("1.2.3")));
  });

  it("reads addresses separated by lines, commas or semicolons", () => {
    assert.deepEqual(parseEmails("A@b.tn, c@d.tn;\n a@B.tn\n\n"), ["a@b.tn", "c@d.tn"]);
    assert.deepEqual(parseEmails(""), []);
  });

  it("goes back and forth between an ISO date and a datetime-local value", () => {
    const local = isoToLocalInput("2026-12-31T22:30:00.000Z");
    assert.match(local, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    assert.equal(localInputToIso(local), "2026-12-31T22:30:00.000Z");
    assert.equal(isoToLocalInput(null), "");
    assert.equal(localInputToIso(""), null);
    assert.equal(localInputToIso("not a date"), null);
  });
});

describe("the form", () => {
  it("round-trips a rich coupon without losing a rule", () => {
    const rich = coupon({
      code: "VIP-10",
      name: "Clients VIP",
      description: "Campagne de fin d’année",
      discountValue: 15,
      maxDiscountAmount: 50,
      minOrderAmount: 120,
      minItems: 2,
      maxUses: 200,
      maxUsesPerCustomer: 1,
      validFrom: "2026-11-01T08:00:00.000Z",
      validUntil: "2026-12-31T22:00:00.000Z",
      firstOrderOnly: true,
      allowedEmails: ["a@b.tn", "c@d.tn"],
      excludeSaleItems: true,
      productIds: ["p1"],
      categoryIds: ["c1", "c2"],
      brandIds: ["b1"],
      excludedProductIds: ["p9"],
      excludedCategoryIds: ["c9"],
    });
    // What the form edits is the coupon without what the server keeps for itself.
    const server = ["id", "batch", "usedCount", "createdAt", "updatedAt", "stats"];
    const input = Object.fromEntries(Object.entries(rich).filter(([key]) => !server.includes(key)));
    assert.deepEqual(formToInput(couponToForm(rich)), input);
  });

  it("opens an existing coupon on the right scope", () => {
    assert.equal(couponToForm(coupon()).scopeMode, "all");
    assert.equal(couponToForm(coupon({ brandIds: ["b1"] })).scopeMode, "selection");
    // exclusions alone are not a scope
    assert.equal(couponToForm(coupon({ excludedProductIds: ["p1"] })).scopeMode, "all");
  });

  it("sends nothing meaningless for a free-shipping coupon, or for a scope that was switched back to everything", () => {
    const free = formToInput(form({ discountType: "FREE_SHIPPING", discountValue: "20", maxDiscountAmount: "5", excludeSaleItems: true, scopeMode: "selection", productIds: ["p1"], excludedProductIds: ["p2"] }));
    assert.equal(free.discountValue, 0);
    assert.equal(free.maxDiscountAmount, null);
    assert.deepEqual([free.productIds, free.excludedProductIds, free.excludeSaleItems], [[], [], false]);

    const all = formToInput(form({ scopeMode: "all", categoryIds: ["c1"], excludedCategoryIds: ["c2"] }));
    assert.deepEqual([all.categoryIds, all.excludedCategoryIds], [[], ["c2"]]);
  });

  it("only keeps a ceiling for a percentage", () => {
    assert.equal(formToInput(form({ discountType: "FIXED", maxDiscountAmount: "5" })).maxDiscountAmount, null);
    assert.equal(formToInput(form({ discountType: "PERCENT", maxDiscountAmount: "5" })).maxDiscountAmount, 5);
  });

  it("upper-cases and trims the code", () => {
    assert.equal(formToInput(form({ code: "  ete-26 " })).code, "ETE-26");
  });
});

describe("what is wrong with the form", () => {
  it("accepts a sound form", () => {
    assert.deepEqual(formErrors(form()), {});
    assert.deepEqual(formErrors(form({ discountType: "FREE_SHIPPING", discountValue: "" })), {});
  });

  it("explains each field", () => {
    assert.ok(formErrors(form({ code: "A" })).code);
    assert.ok(formErrors(form({ code: "AB CD" })).code);
    assert.ok(formErrors(form({ discountValue: "" })).discountValue);
    assert.ok(formErrors(form({ discountValue: "0" })).discountValue);
    assert.match(formErrors(form({ discountValue: "120" })).discountValue ?? "", /100/);
    assert.equal(formErrors(form({ discountType: "FIXED", discountValue: "120" })).discountValue, undefined);
    assert.ok(formErrors(form({ maxDiscountAmount: "-3" })).maxDiscountAmount);
    assert.ok(formErrors(form({ minOrderAmount: "abc" })).minOrderAmount);
    assert.ok(formErrors(form({ minItems: "1.5" })).minItems);
    assert.ok(formErrors(form({ maxUses: "0" })).maxUses);
    assert.ok(formErrors(form({ maxUsesPerCustomer: "-1" })).maxUsesPerCustomer);
    assert.ok(formErrors(form({ validFrom: "2026-07-01T10:00", validUntil: "2026-06-01T10:00" })).validUntil);
    assert.match(formErrors(form({ allowedEmails: "ok@shop.tn\nnope" })).allowedEmails ?? "", /nope/);
  });

  it("needs something chosen when the discount is limited to a selection", () => {
    assert.ok(formErrors(form({ scopeMode: "selection" })).scopeMode);
    assert.equal(formErrors(form({ scopeMode: "selection", brandIds: ["b1"] })).scopeMode, undefined);
    // a free-shipping coupon has no scope to complete
    assert.equal(formErrors(form({ discountType: "FREE_SHIPPING", scopeMode: "selection" })).scopeMode, undefined);
  });

  it("does not demand a code that the server will generate", () => {
    assert.equal(formErrors(form({ code: "" }), { codeIsGenerated: true }).code, undefined);
  });
});

describe("the sentence under the form", () => {
  it("reads back the rules", () => {
    assert.equal(plain(describeCoupon(form())), "15 % de remise, sur tout le catalogue.");
    assert.equal(
      plain(describeCoupon(form({ maxDiscountAmount: "50", scopeMode: "selection", categoryIds: ["a", "b"], brandIds: ["x"], excludeSaleItems: true, minOrderAmount: "100", firstOrderOnly: true, maxUsesPerCustomer: "1", maxUses: "200" }))),
      "15 % de remise (plafonnée à 50,00 €), sur 2 catégories, 1 marque, hors articles en promotion, dès 100,00 € d’achat, pour une première commande, 1 utilisation par client, limité à 200 utilisations au total.",
    );
    assert.equal(plain(describeCoupon(form({ discountType: "FIXED", discountValue: "20" }))), "20,00 € de remise, sur tout le catalogue.");
    assert.equal(describeCoupon(form({ discountType: "FREE_SHIPPING", minOrderAmount: "200", scopeMode: "selection" })).replace(/[\u00a0\u202f]/g, " "), "Livraison offerte, dès 200,00 € d’achat.");
    assert.equal(describeCoupon(form({ discountValue: "" })), "Remise à définir, sur tout le catalogue.");
  });

  it("says when the selection is still to be chosen", () => {
    assert.match(describeCoupon(form({ scopeMode: "selection" })), /sélection à choisir/);
  });
});

describe("generated codes", () => {
  it("builds a prefix and a random body that avoids look-alike characters", () => {
    assert.match(generateCode("ete", 8), /^ETE-[A-HJKMNP-Z2-9]{8}$/);
    assert.match(generateCode("", 6), /^[A-HJKMNP-Z2-9]{6}$/);
    assert.match(generateCode("a b!-", 4), /^AB-[A-HJKMNP-Z2-9]{4}$/);
  });

  it("is repeatable with a fixed source and varies with the real one", () => {
    assert.equal(generateCode("X", 4, () => 0), "X-AAAA");
    assert.equal(new Set(Array.from({ length: 200 }, () => generateCode("", 8))).size, 200);
  });

  it("yields codes the form accepts", () => {
    assert.deepEqual(formErrors(form({ code: generateCode("SOLDES", 8) })), {});
  });
});

describe("csv export", () => {
  it("writes one line per coupon, readable by a French spreadsheet", () => {
    const csv = couponsToCsv(
      [coupon({ code: "ETE-1", name: "Soldes d’été", discountValue: 15, usedCount: 3, maxUses: 10, validUntil: "2026-12-31T12:00:00Z", stats: { orders: 3, discountTotal: 45.5, revenue: 1200 } })],
      now,
    );
    const lines = csv.replace("\uFEFF", "").trimEnd().split("\r\n");
    assert.ok(csv.startsWith("\uFEFF"));
    assert.equal(lines.length, 2);
    assert.match(lines[0], /^"Code";"Nom";"Remise";"Statut"/);
    assert.equal(lines[1], '"ETE-1";"Soldes d’été";"-15 %";"Actif";"3";"10";"3";"45.500";"1200.000";"";"31/12/2026"');
  });

  it("quotes quotes and never lets a cell run as a formula", () => {
    const csv = couponsToCsv([coupon({ code: "X-1", name: '=HYPERLINK("http://evil")' }), coupon({ code: "X-2", name: 'Dit "oui"; non' })], now);
    const [, first, second] = csv.trimEnd().split("\r\n");
    assert.match(first, /;"'=HYPERLINK\(""http:\/\/evil""\)";/);
    assert.match(second, /;"Dit ""oui""; non";/);
  });
});

describe("printable sheet", () => {
  it("has one ticket per code, with what it gives and until when", () => {
    const html = couponsToPrintHtml([coupon({ code: "AAA-111" }), coupon({ id: "c2", code: "BBB-222", discountType: "FREE_SHIPPING", discountValue: 0, minOrderAmount: 100 })], { title: "Newsletter" });
    assert.equal(html.match(/<article class="card">/g)?.length, 2);
    assert.ok(html.includes("AAA-111") && html.includes("BBB-222"));
    assert.ok(html.includes("Livraison offerte"));
    assert.ok(html.includes("Sans limite de date"));
    assert.ok(html.includes("2 codes"));
  });

  it("never lets a name or a code run as markup", () => {
    const html = couponsToPrintHtml([coupon({ code: "<img src=x onerror=alert(1)>" })], { title: "<script>x</script>" });
    assert.ok(!html.includes("<img src=x"));
    assert.ok(!html.includes("<script>x</script>"));
    assert.ok(html.includes("&lt;img src=x"));
  });
});

describe("date picker helpers", () => {
  it("reads and writes the value of a datetime-local field, refusing dates that do not exist", () => {
    assert.deepEqual(parseLocal("2026-12-21T14:30"), { year: 2026, month: 12, day: 21, hour: 14, minute: 30 });
    assert.equal(formatLocal({ year: 2026, month: 1, day: 5, hour: 9, minute: 0 }), "2026-01-05T09:00");
    assert.equal(parseLocal(""), null);
    assert.equal(parseLocal("2026-02-30T10:00"), null);
  });

  it("lays a month out in 42 days starting on a Monday", () => {
    const grid = monthGrid(2026, 12); // 1 December 2026 is a Tuesday
    assert.equal(grid.length, 42);
    assert.deepEqual(grid[0], { year: 2026, month: 11, day: 30, outside: true });
    assert.deepEqual(grid[1], { year: 2026, month: 12, day: 1, outside: false });
    assert.equal(grid.filter((cell) => !cell.outside).length, 31);
  });

  it("compares and moves days", () => {
    assert.ok(compareDays({ year: 2026, month: 12, day: 31 }, { year: 2027, month: 1, day: 1 }) < 0);
    assert.deepEqual(addDays(new Date(2026, 11, 30), 3), { year: 2027, month: 1, day: 2 });
  });
});
