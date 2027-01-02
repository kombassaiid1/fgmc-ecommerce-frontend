"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { OrderSteps } from "@/components/cart/order-steps";
import { AlertCircle, ArrowLeft, ArrowRight, Check, Minus, Package, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { CouponField } from "@/components/cart/coupon-field";
import { useVacationMessage, VacationReminder } from "@/components/vacation-reminder";
import { getImageUrl } from "@/lib/api";
import { useCartPricing } from "@/hooks/use-cart-pricing";
import { cartLineHt, cartLineTtc, cartUnitTtc, useCartStore, type CartItem } from "@/lib/stores/cart-store";

function parsePrice(value: string): number {
  const parsed = Number.parseFloat(
    String(value).replace(/[^0-9.,-]/g, "").replace(",", "."),
  );
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatEuro(value: number): string {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/** Splits a price into euros ("1 026") and cents ("96") for typographic display. */
function splitPrice(value: number) {
  const totalCents = Math.round(value * 100);
  return {
    euros: new Intl.NumberFormat("fr-FR").format(Math.floor(totalCents / 100)),
    cents: String(totalCents % 100).padStart(2, "0"),
  };
}

function buildItemHref(item: {
  categorySlug?: string | null;
  productSlug: string;
}) {
  const productSlug = item.productSlug.trim().replace(/^\/+|\/+$/g, "");
  const categorySlug = item.categorySlug?.trim().replace(/^\/+|\/+$/g, "");
  return categorySlug ? `/${categorySlug}/${productSlug}.html` : `/${productSlug}.html`;
}

/** Same big-euros / small-cents price as the product card. */
function BigPrice({ value, size = "md" }: { value: number; size?: "md" | "lg" }) {
  const { euros, cents } = splitPrice(value);
  return (
    <span
      className="whitespace-nowrap font-semibold leading-none tracking-tight tabular-nums"
      aria-label={formatEuro(value)}>
      <span className={size === "lg" ? "text-[34px]" : "text-[21px]"} aria-hidden="true">{euros}</span>
      <span className={size === "lg" ? "align-top text-lg" : "align-top text-[13px]"} aria-hidden="true">,{cents}</span>
      <span className={size === "lg" ? "ml-1 text-base" : "ml-0.5 text-xs"} aria-hidden="true">€</span>
    </span>
  );
}

/** Quantity you can type: tap the number to enter 50 spools at once. */
function QtyInput({
  value,
  label,
  onCommit,
}: {
  value: number;
  label: string;
  onCommit: (qty: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const next = Number.parseInt(draft, 10);
    if (Number.isFinite(next) && next >= 1 && next !== value) onCommit(next);
    setDraft(null);
  };
  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      aria-label={label}
      value={draft ?? String(value)}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setDraft(event.target.value.replace(/\D/g, "").slice(0, 4))}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") setDraft(null);
      }}
      className="h-8 w-10 rounded-full bg-transparent text-center text-sm font-semibold tabular-nums outline-none focus:bg-[var(--cart-linen)] focus-visible:ring-2 focus-visible:ring-[var(--cart-royal)]"
    />
  );
}

const LEAVE_MS = 220;

/** "Passer la commande", available once the server has checked the prices and every line can be bought. */
function CheckoutAction({ pricing, className }: { pricing: ReturnType<typeof useCartPricing>; className: string }) {
  if (pricing.status === "error") {
    return (
      <button type="button" onClick={pricing.refresh} className={className}>
        Vérifier à nouveau les prix
      </button>
    );
  }
  if (pricing.blocking) {
    return (
      <button type="button" disabled className={className}>
        {pricing.status === "loading" ? "Vérification des prix…" : "Corrigez votre panier"}
      </button>
    );
  }
  return (
    <Link href="/checkout" className={className}>
      Passer la commande
      <ArrowRight className="ml-2 size-4 transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden="true" />
    </Link>
  );
}

export default function CartPage() {
  const itemsByKey = useCartStore((state) => state.items);
  const items = useMemo(() => Object.values(itemsByKey), [itemsByKey]);
  const setItemQty = useCartStore((state) => state.setItemQty);
  const removeItem = useCartStore((state) => state.removeItem);
  const addItem = useCartStore((state) => state.addItem);
  const clearCart = useCartStore((state) => state.clear);
  const [leaving, setLeaving] = useState<Set<string>>(new Set());

  const restore = useCallback(
    (removed: CartItem[]) => {
      for (const { qty, ...rest } of removed) {
        const payload: Parameters<typeof addItem>[0] = { ...rest };
        delete (payload as { key?: string }).key;
        addItem(payload, qty);
      }
    },
    [addItem],
  );

  /** Removes a line after a short exit, and offers to put it back. */
  const removeWithUndo = (item: CartItem) => {
    setLeaving((prev) => new Set(prev).add(item.key));
    window.setTimeout(() => {
      removeItem(item.key);
      setLeaving((prev) => {
        const next = new Set(prev);
        next.delete(item.key);
        return next;
      });
      toast("Article retiré du panier", {
        description: item.title,
        duration: 6000,
        action: { label: "Annuler", onClick: () => restore([item]) },
      });
    }, LEAVE_MS);
  };

  const emptyCart = () => {
    const snapshot = items;
    clearCart();
    toast("Panier vidé", {
      duration: 6000,
      action: { label: "Annuler", onClick: () => restore(snapshot) },
    });
  };

  // The server prices the cart (prices, promotions, tax, stock): what is shown here is what will be charged.
  const pricing = useCartPricing();
  const productsSubtotalTtc = useMemo(
    () => Math.round(items.reduce((sum, item) => sum + cartLineTtc(item), 0) * 100) / 100,
    [items],
  );
  // What the code takes off, as the server worked it out (0 until it has answered).
  const discount = pricing.quote?.discount ?? 0;
  const payableTtc = Math.max(0, Math.round((productsSubtotalTtc - discount) * 100) / 100);
  const unitCount = useMemo(
    () => items.reduce((sum, item) => sum + Math.max(0, item.qty ?? 0), 0),
    [items],
  );
  const hasItems = items.length > 0;
  // On phones the fixed bottom bar is taller while the congé message is in it.
  const vacationMessage = useVacationMessage();

  const checkoutClass =
    "group min-h-12 items-center justify-center rounded-full bg-[#ffd23f] px-6 text-sm font-semibold text-[#0f1f45] transition-colors duration-200 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffd23f] disabled:cursor-not-allowed disabled:bg-white/15 disabled:text-white/70";

  return (
    <main
      className={`bg-[var(--cart-linen)] text-[var(--cart-ink)] lg:pb-0 ${hasItems ? (vacationMessage ? "pb-56" : "pb-24") : ""}`}
      style={
        {
          "--cart-ink": "#0f1f45",
          "--cart-royal": "#153675",
          "--cart-thread": "#d6202e",
          "--cart-linen": "#f2f5fa",
          "--cart-seam": "#b4c2dc",
          "--cart-line": "#d5deee",
          "--cart-muted": "#5b6b8a",
        } as React.CSSProperties
      }>
      <div className="mx-auto w-full max-w-[1120px] px-4 py-6 sm:px-6 lg:py-8">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="flex items-baseline gap-3">
            <h1 className="text-2xl! font-semibold! leading-none! tracking-tight">Votre panier</h1>
            {hasItems ? (
              <p className="text-sm tabular-nums text-[var(--cart-muted)]">
                {unitCount} article{unitCount !== 1 ? "s" : ""}
              </p>
            ) : null}
          </div>
          {hasItems ? <OrderSteps current={0} /> : null}
        </header>

        {!hasItems ? (
          <section className="mx-auto max-w-md rounded-2xl border border-dashed border-[var(--cart-seam)] bg-white px-6 py-12 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-full bg-[var(--cart-ink)] text-[#ffd23f]">
              <ShoppingBag className="size-6" aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-lg! font-semibold!">Votre panier est vide</h2>
            <p className="mt-1.5 text-sm text-[var(--cart-muted)]">Les produits que vous ajoutez apparaîtront ici.</p>
            <Link
              href="/categorie-produit"
              className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--cart-royal)] px-6 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[var(--cart-ink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
              Voir les produits
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </section>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
            <section className="min-w-0" aria-label="Articles du panier">
              <ul className="divide-y divide-dashed divide-[var(--cart-line)] overflow-hidden rounded-2xl bg-white shadow-[0_0_0_1px_var(--cart-line),0_24px_48px_-36px_rgba(15,31,69,0.55)]">
                {items.map((item) => {
                  const image = item.image?.trim() ? getImageUrl(item.image) : null;
                  const unitHt = parsePrice(item.price);
                  const unitTtc = cartUnitTtc(item);
                  const lineHt = cartLineHt(item);
                  const lineTtc = cartLineTtc(item);
                  const href = buildItemHref(item);
                  const issue = pricing.issueFor(item);

                  return (
                    <li
                      key={item.key}
                      className={`grid grid-cols-[72px_minmax(0,1fr)] gap-x-4 gap-y-3 p-3 transition-[opacity,transform,background-color] duration-200 hover:bg-[#fafbfe] motion-reduce:transition-none sm:grid-cols-[88px_minmax(0,1fr)_auto] sm:p-4 ${
                        leaving.has(item.key) ? "-translate-x-3 opacity-0" : ""
                      }`}>
                      <Link
                        href={href}
                        aria-label={item.title}
                        className="group/photo block size-[72px] shrink-0 overflow-hidden rounded-xl border border-[var(--cart-line)] bg-white sm:size-[88px]">
                        {image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={image} alt="" loading="lazy" className="size-full object-contain transition-transform duration-300 group-hover/photo:scale-110 motion-reduce:transition-none" />
                        ) : (
                          <span className="grid size-full place-items-center text-[#9fb0cc]">
                            <Package className="size-6" aria-hidden="true" />
                          </span>
                        )}
                      </Link>

                      <div className="flex min-w-0 flex-col">
                        <Link
                          href={href}
                          className="line-clamp-2 text-sm font-semibold leading-snug transition-colors duration-200 hover:text-[var(--cart-royal)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
                          {item.title}
                        </Link>
                        {item.variantLabel ? <p className="mt-0.5 text-xs text-[var(--cart-muted)]">{item.variantLabel}</p> : null}
                        <p className="mt-0.5 text-xs tabular-nums text-[var(--cart-muted)]">
                          {formatEuro(unitTtc)} TTC · {formatEuro(unitHt)} HT l’unité
                        </p>
                        {issue ? (
                          <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-[var(--cart-thread)]">
                            <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {issue.message}
                              {issue.code === "INSUFFICIENT_STOCK" && issue.available ? (
                                <button
                                  type="button"
                                  onClick={() => setItemQty(item.key, issue.available ?? 1)}
                                  className="ml-2 cursor-pointer rounded underline underline-offset-4 focus-visible:outline focus-visible:outline-2">
                                  Mettre {issue.available}
                                </button>
                              ) : null}
                            </span>
                          </p>
                        ) : null}

                        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2.5">
                          <div className="flex items-center rounded-full bg-[var(--cart-linen)] p-0.5">
                            <button
                              type="button"
                              onClick={() => (item.qty <= 1 ? removeWithUndo(item) : setItemQty(item.key, item.qty - 1))}
                              aria-label={item.qty <= 1 ? `Retirer ${item.title} du panier` : `Diminuer la quantité de ${item.title}`}
                              className={`grid size-8 cursor-pointer place-items-center rounded-full bg-white shadow-sm transition-colors duration-200 focus-visible:outline focus-visible:outline-2 ${
                                item.qty <= 1 ? "text-[var(--cart-thread)] hover:bg-[#fdecee]" : "text-[var(--cart-royal)] hover:bg-[var(--cart-royal)] hover:text-white"
                              }`}>
                              {item.qty <= 1 ? <Trash2 className="size-3.5" aria-hidden="true" /> : <Minus className="size-3.5" aria-hidden="true" />}
                            </button>
                            <QtyInput value={item.qty} label={`Quantité de ${item.title}`} onCommit={(qty) => setItemQty(item.key, qty)} />
                            <button
                              type="button"
                              onClick={() => setItemQty(item.key, item.qty + 1)}
                              aria-label={`Augmenter la quantité de ${item.title}`}
                              className="grid size-8 cursor-pointer place-items-center rounded-full bg-white text-[var(--cart-royal)] shadow-sm transition-colors duration-200 hover:bg-[var(--cart-royal)] hover:text-white focus-visible:outline focus-visible:outline-2">
                              <Plus className="size-3.5" aria-hidden="true" />
                            </button>
                          </div>
                          {/* At one piece the stepper already shows a bin. */}
                          {item.qty > 1 ? (
                            <button
                              type="button"
                              onClick={() => removeWithUndo(item)}
                              aria-label={`Retirer ${item.title} du panier`}
                              className="inline-flex min-h-9 cursor-pointer items-center rounded-full px-2 text-xs font-medium text-[var(--cart-muted)] transition-colors duration-200 hover:text-[var(--cart-thread)] focus-visible:outline focus-visible:outline-2">
                              Retirer
                            </button>
                          ) : null}
                        </div>
                      </div>

                      <div className="col-span-2 flex items-baseline justify-between gap-3 sm:col-span-1 sm:flex-col sm:items-end sm:justify-center sm:gap-1">
                        <span className="text-xs text-[var(--cart-muted)] sm:hidden">Total de la ligne</span>
                        <div className="text-right">
                          <div className="flex items-baseline justify-end gap-x-1">
                            <BigPrice value={lineTtc} />
                            <span className="text-[11px] font-medium text-[var(--cart-muted)]">TTC</span>
                          </div>
                          <p className="mt-1 text-xs tabular-nums text-[var(--cart-muted)]">{formatEuro(lineHt)} HT</p>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                <Link
                  href="/categorie-produit"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded text-sm font-semibold text-[var(--cart-royal)] transition-opacity duration-200 hover:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  Continuer mes achats
                </Link>
                <button
                  type="button"
                  onClick={emptyCart}
                  className="inline-flex min-h-10 cursor-pointer items-center rounded px-2 text-xs font-medium text-[var(--cart-muted)] transition-colors duration-200 hover:text-[var(--cart-thread)] focus-visible:outline focus-visible:outline-2">
                  Vider le panier
                </button>
              </div>
            </section>

            {/* Order summary: the details on white, the total on the navy cutting mat below. */}
            <aside aria-label="Récapitulatif" className="lg:sticky lg:top-[11.5rem] lg:flex lg:max-h-[calc(100dvh-12.25rem)] lg:flex-col">
              <div className="rounded-t-2xl border border-b-0 border-[var(--cart-line)] bg-white p-4 lg:min-h-0 lg:overflow-y-auto">
                <h2 className="text-sm! font-semibold!">Récapitulatif</h2>
                <dl className="mt-3 space-y-2 text-sm">
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-[var(--cart-muted)]">Articles ({unitCount})</dt>
                    <dd className="tabular-nums">{formatEuro(productsSubtotalTtc)}</dd>
                  </div>
                  {discount > 0 ? (
                    <div className="flex items-baseline justify-between gap-4 font-semibold text-emerald-800">
                      <dt>Code {pricing.quote?.couponCode}</dt>
                      <dd className="tabular-nums">−{formatEuro(discount)}</dd>
                    </div>
                  ) : null}
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-[var(--cart-muted)]">Livraison</dt>
                    <dd className="flex items-center gap-1 text-right text-[var(--cart-muted)]">
                      {pricing.quote?.freeShipping ? (
                        <>
                          <Check className="size-3.5 text-emerald-700" aria-hidden="true" />
                          Offerte
                        </>
                      ) : (
                        "Calculée à la caisse"
                      )}
                    </dd>
                  </div>
                </dl>
                <CouponField pricing={pricing} className="mt-3" />
                {pricing.status === "error" ? (
                  <p role="alert" className="mt-3 text-xs text-[var(--cart-thread)]">
                    Les prix n’ont pas pu être vérifiés. {pricing.error}
                  </p>
                ) : null}
                <VacationReminder className="mt-3" />
              </div>

              <div className="relative shrink-0 rounded-b-2xl bg-[var(--cart-ink)] p-4 text-white">
                <div aria-hidden="true" className="absolute inset-x-0 -top-px border-t-2 border-dashed border-[var(--cart-thread)]" />
                <div className="flex items-end justify-between gap-4 pt-1" aria-live="polite">
                  <span className="pb-0.5 text-sm font-medium text-white/75">Total TTC</span>
                  <BigPrice value={payableTtc} size="lg" />
                </div>
                <p className="mt-1.5 text-xs text-white/65">Hors frais de livraison, calculés selon votre adresse.</p>
                <CheckoutAction pricing={pricing} className={`mt-4 hidden w-full lg:flex ${checkoutClass}`} />
              </div>
            </aside>
          </div>
        )}
      </div>

      {/* Phone: the total and the order button stay in reach. */}
      {hasItems ? (
        <div className="fixed inset-x-0 bottom-0 max-md:bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 flex flex-wrap items-center justify-between gap-4 bg-[var(--cart-ink)] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-white shadow-[0_-8px_24px_rgba(15,31,69,0.25)] lg:hidden">
          <VacationReminder className="-mb-1 w-full" />
          <div>
            <p className="text-[11px] text-white/70">Total TTC hors livraison</p>
            <BigPrice value={payableTtc} />
          </div>
          <CheckoutAction pricing={pricing} className={`inline-flex flex-1 ${checkoutClass}`} />
        </div>
      ) : null}
    </main>
  );
}
