"use client";

import { useEffect, useRef, useState } from "react";

import { getPayPalPublicConfig, type PayPalPublicConfig } from "@/lib/api/paypal";
import { getPayPalInstance } from "@/lib/paypal-sdk";

let configRequest: Promise<PayPalPublicConfig> | null = null;

/** PayPal's own "Payez en 4X" message for an amount. PayPal decides the wording and whether the amount qualifies. */
export function PayLaterMessage({ amount, className }: { amount: number; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [config, setConfig] = useState<PayPalPublicConfig | null>(null);
  const value = amount.toFixed(2);

  useEffect(() => {
    configRequest ??= getPayPalPublicConfig();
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

  useEffect(() => {
    const node = host.current;
    if (!node || !config?.enabled || !config.clientId || !(amount > 0)) return;
    let cancelled = false;
    getPayPalInstance(config.clientId, config.mode)
      .then((paypal) => {
        if (cancelled) return;
        paypal.createPayPalMessages({ currencyCode: "EUR" });
        const message = document.createElement("paypal-message");
        message.setAttribute("auto-bootstrap", "");
        message.setAttribute("amount", value);
        message.setAttribute("currency-code", "EUR");
        node.replaceChildren(message);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      node.replaceChildren();
    };
  }, [config, amount, value]);

  return <div ref={host} className={className} />;
}
