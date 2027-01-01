"use client";

import { useEffect, useState } from "react";
import { SiKlarna } from "react-icons/si";

import { getStripePublicConfig, type StripePublicConfig } from "@/lib/api/stripe";

export type PayLaterMethod = "klarna" | "alma";

let configRequest: Promise<StripePublicConfig> | null = null;

const button =
  "flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 text-sm font-semibold transition-shadow duration-200 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none";

/** "Pay with Klarna / Alma" for one product: shown only for what the Stripe account allows and the amount fits. */
export function PayLaterButtons({ amount, disabled, onChoose }: { amount: number; disabled?: boolean; onChoose: (method: PayLaterMethod) => void }) {
  const [config, setConfig] = useState<StripePublicConfig | null>(null);

  useEffect(() => {
    configRequest ??= getStripePublicConfig();
    let cancelled = false;
    configRequest
      .then((data) => {
        if (!cancelled) setConfig(data);
      })
      .catch(() => {
        configRequest = null;
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const klarna = Boolean(config?.enabled && config.klarna);
  // The same limits as at checkout.
  const alma = Boolean(config?.enabled && config.alma && amount >= 50 && amount <= 5000);
  if (!klarna && !alma) return null;

  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {klarna ? (
        <button type="button" className={`${button} bg-[#ffa8cd] text-[#17120f]`} disabled={disabled} onClick={() => onChoose("klarna")}>
          Payer avec <SiKlarna className="size-9" aria-hidden="true" />
          <span className="sr-only">Klarna</span>
        </button>
      ) : null}
      {alma ? (
        <button type="button" className={`${button} border border-[#fa5022] bg-white text-[#17120f]`} disabled={disabled} onClick={() => onChoose("alma")}>
          Payer avec <span className="text-base font-bold text-[#fa5022]">alma</span>
        </button>
      ) : null}
    </div>
  );
}
