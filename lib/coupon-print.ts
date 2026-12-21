import type { Coupon } from "./api/coupons";
import { conditionsOf, formatValidity, ticketFace } from "./coupon-utils.ts";

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** What the sheet is titled: the batch it holds, or a plain title. */
export type PrintOptions = {
  title: string;
  shop?: string;
  /** The shop's address, printed as where to type the code ("france-general.tn"). */
  site?: string;
};

/**
 * A printable sheet of codes: one cut-out ticket per code, ten to a page on A4, kept whole across page breaks.
 * Each ticket is a small voucher: a blue stub with the value (stitched, like the shop's labels), a perforation
 * with scissors, the code in a field-like box, its rules as chips, and how to use it. Plain HTML so that it opens
 * in its own window and prints without the admin around it. Every value that comes from a coupon is escaped.
 */
export function couponsToPrintHtml(coupons: Coupon[], options: PrintOptions): string {
  const shop = options.shop ?? "France Général";
  const how = options.site ? `Saisir à la commande sur ${options.site}` : "Saisir à la commande";
  const cards = coupons
    .map((coupon) => {
      const rules = conditionsOf(coupon);
      const free = coupon.discountType === "FREE_SHIPPING";
      const face = ticketFace(coupon.discountType, coupon.discountValue);
      return `<article class="card">
  <div class="stub">
    ${
      free
        ? `<span class="free">Livraison offerte</span>`
        : `<span class="big">−${escapeHtml(face.big)}<small>${escapeHtml(face.unit)}</small></span><span class="caption">${escapeHtml(face.caption)}</span>`
    }
  </div>
  <div class="cut" aria-hidden="true"><span>✂</span></div>
  <div class="body">
    <div class="shop">${escapeHtml(shop)} <span>Machines à coudre</span></div>
    <div class="label">Code promo</div>
    <div class="code">${escapeHtml(coupon.code)}</div>
    ${rules.length > 0 ? `<ul class="rules">${rules.map((rule) => `<li>${escapeHtml(rule)}</li>`).join("")}</ul>` : ""}
    <div class="foot"><span>${escapeHtml(formatValidity(coupon))}</span><span>${escapeHtml(how)}</span></div>
  </div>
</article>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>${escapeHtml(options.title)}</title>
<style>
  @page { size: A4; margin: 12mm; }
  :root { --ink: #0f1f45; --royal: #153675; --thread: #d6202e; --linen: #f2f5fa; --seam: #b4c2dc; --muted: #5b6b8a; --paper: #fff; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Oswald, "Arial Narrow", Arial, sans-serif; color: var(--ink); -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  header { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 5mm; padding-bottom: 2mm; border-bottom: 0.4mm dashed var(--seam); }
  h1 { margin: 0; font-size: 15pt; }
  header span { font-size: 9pt; color: var(--muted); }
  .sheet { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; }

  /* The voucher: a stub, a perforation, a body. The half-circles are bitten out of the paper on the perforation. */
  .card { --stub: 31mm; --mid: 32.5mm; --notch: 2.2mm; position: relative; display: grid; grid-template-columns: var(--stub) 3mm 1fr; height: 45mm; break-inside: avoid; border-radius: 2.5mm; background: var(--paper);
    border: 0.35mm solid var(--seam); overflow: hidden;
    -webkit-mask: radial-gradient(circle var(--notch) at var(--mid) 0, transparent 96%, #000) top / 100% 51% no-repeat, radial-gradient(circle var(--notch) at var(--mid) 100%, transparent 96%, #000) bottom / 100% 51% no-repeat;
    mask: radial-gradient(circle var(--notch) at var(--mid) 0, transparent 96%, #000) top / 100% 51% no-repeat, radial-gradient(circle var(--notch) at var(--mid) 100%, transparent 96%, #000) bottom / 100% 51% no-repeat; }

  .stub { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1mm; padding: 3mm; background: var(--royal); color: var(--paper); text-align: center; }
  /* The seam sewn around the stub. */
  .stub::before { content: ""; position: absolute; inset: 1.6mm; border: 0.35mm dashed rgba(255, 255, 255, 0.55); border-radius: 1.4mm; }
  .big { font-size: 25pt; font-weight: 600; line-height: 1; letter-spacing: -0.01em; }
  .big small { margin-left: 0.4mm; font-size: 13pt; font-weight: 500; }
  .caption { font-size: 8pt; opacity: 0.9; }
  .free { font-size: 13pt; font-weight: 600; line-height: 1.15; padding: 0 2mm; }

  /* The perforation: a white strip with a dashed line and scissors, between the stub and the body. */
  .cut { position: relative; background: var(--paper); }
  .cut::before { content: ""; position: absolute; left: 50%; top: 3.5mm; bottom: 3.5mm; border-left: 0.4mm dashed var(--muted); }
  .cut span { position: absolute; left: 50%; top: 10mm; translate: -50% 0; rotate: 90deg; padding: 0 0.6mm; background: var(--paper); font-size: 9pt; line-height: 1; color: var(--muted); }

  .body { display: flex; flex-direction: column; justify-content: center; gap: 1.2mm; min-width: 0; padding: 3mm 4mm 3mm 5mm; }
  .shop { font-size: 8pt; font-weight: 600; letter-spacing: 0.02em; }
  .shop span { margin-left: 1mm; font-weight: 400; color: var(--muted); }
  .label { margin-top: 0.6mm; font-size: 7pt; color: var(--muted); }
  .code { align-self: flex-start; max-width: 100%; padding: 0.8mm 2.6mm; border: 0.4mm dashed var(--royal); border-radius: 1.2mm; background: var(--linen); font-size: 15pt; font-weight: 600; letter-spacing: 0.09em; line-height: 1.25; overflow-wrap: anywhere; }
  .rules { display: flex; flex-wrap: wrap; gap: 1mm; margin: 0; padding: 0; list-style: none; }
  .rules li { padding: 0 1.8mm; border: 0.25mm solid var(--seam); border-radius: 2mm; font-size: 7pt; line-height: 1.5; color: var(--muted); }
  /* A line of red stitches closes the ticket. */
  .foot { display: flex; justify-content: space-between; gap: 2mm; margin-top: auto; padding-top: 1.4mm; font-size: 7pt; color: var(--muted); border-top: 0.45mm dashed var(--thread); }
  .foot span:last-child { text-align: right; }

  @media screen { body { padding: 12mm; max-width: 210mm; margin: 0 auto; } }
</style>
</head>
<body>
<header><h1>${escapeHtml(options.title)}</h1><span>${coupons.length} code${coupons.length > 1 ? "s" : ""} · à découper</span></header>
<section class="sheet">
${cards}
</section>
<script>window.addEventListener("load", function () { setTimeout(function () { window.print(); }, 300); });</script>
</body>
</html>`;
}

/** Opens the sheet in a new window and prints it. False when the browser blocked the window. */
export function printCoupons(coupons: Coupon[], options: PrintOptions): boolean {
  const printWindow = window.open("", "_blank");
  if (!printWindow) return false;
  printWindow.document.open();
  printWindow.document.write(couponsToPrintHtml(coupons, { site: window.location.host, ...options }));
  printWindow.document.close();
  return true;
}
