"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { Check, Loader2, Tag, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { useCartPricing } from "@/hooks/use-cart-pricing";

type Pricing = ReturnType<typeof useCartPricing>;

/**
 * The promo code box of the cart and the checkout. The server decides whether a code applies and by how much:
 * this only asks and shows its answer.
 */
export function CouponField({ pricing, className }: { pricing: Pricing; className?: string }) {
  const inputId = useId();
  const messageId = useId();
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);

  const applied = pricing.quote?.couponCode ?? null;
  const checking = pricing.status === "loading" && Boolean(pricing.couponCode);
  const error = pricing.couponError;

  function submit() {
    const code = draft.trim();
    if (!code) return;
    pricing.applyCoupon(code);
    setDraft("");
  }

  if (applied) {
    const free = pricing.quote?.freeShipping;
    const discount = pricing.quote?.discount ?? 0;
    return (
      <div className={className}>
        <div className="flex items-center justify-between gap-3 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900">
          <span className="flex min-w-0 items-center gap-2" role="status">
            <Check className="size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0">
              <span className="font-semibold tracking-wide">{applied}</span>
              <span className="block text-xs">
                {free && discount === 0 ? "Livraison offerte" : free ? "Remise et livraison offerte" : "Code appliqué"}
              </span>
            </span>
          </span>
          <button
            type="button"
            onClick={pricing.removeCoupon}
            aria-label={`Retirer le code ${applied}`}
            className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-emerald-100 focus-visible:outline focus-visible:outline-2">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  // Not a <form>: the checkout page already is one.
  return (
    <div className={className}>
      {!open && !error ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2">
          <Tag className="size-4" aria-hidden="true" />
          Avez-vous un code promo ?
        </button>
      ) : (
        <div>
          <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium">
            Code promo
          </label>
          <div className="flex gap-2">
            <Input
              id={inputId}
              value={draft}
              onChange={(event) => setDraft(event.target.value.toUpperCase())}
              onKeyDown={(event: KeyboardEvent) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                submit();
              }}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={40}
              autoFocus={open}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? messageId : undefined}
              className="h-11 flex-1 uppercase"
            />
            <Button type="button" onClick={submit} variant="outline" disabled={!draft.trim() || checking} className="h-11 px-5">
              {checking ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              Appliquer
            </Button>
          </div>
          {error ? (
            <p id={messageId} role="alert" className="mt-2 text-sm text-destructive">
              {pricing.couponCode ? <span className="font-semibold">{pricing.couponCode} : </span> : null}
              {error}{" "}
              <button type="button" onClick={pricing.removeCoupon} className="cursor-pointer font-semibold underline underline-offset-4">
                Retirer
              </button>
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
