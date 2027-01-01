"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

import { capturePayPalOrder, createPayPalOrder, getPayPalPublicConfig } from "@/lib/api/paypal";
import { getPayPalInstance } from "@/lib/paypal-sdk";

type Result = { paid: boolean; pending: boolean; mode: "sandbox" | "live" };

type Props = {
  amount: number;
  /**
   * Called on the click, before PayPal opens. Returns null to stop (the form is not complete), otherwise how to get
   * the id of the shop order to pay: an existing one, or one saved at that moment.
   */
  prepare: () => (() => Promise<string | null>) | null;
  onDone: (orderId: string, result: Result) => void;
  /** The customer left PayPal without paying, after the shop order was saved. */
  onAbort?: (orderId: string) => void;
  /** On a dark background. */
  onDark?: boolean;
};

/** The PayPal button and, when the amount and buyer qualify, the "4X" button. */
export function PayPalButtons({ amount, prepare, onDone, onAbort, onDark = false }: Props) {
  const muted = onDark ? "text-white/75" : "text-muted-foreground";
  const host = useRef<HTMLDivElement>(null);
  const handlers = useRef({ prepare, onDone, onAbort });
  /** The shop order of the payment in progress. */
  const attempt = useRef<Promise<string | null>>(Promise.resolve(null));
  const [state, setState] = useState<"loading" | "ready" | "paying" | "unavailable">("loading");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    handlers.current = { prepare, onDone, onAbort };
  });

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    let cancelled = false;

    (async () => {
      const config = await getPayPalPublicConfig();
      if (!config.enabled || !config.clientId) {
        if (!cancelled) setState("unavailable");
        return;
      }
      const paypal = await getPayPalInstance(config.clientId, config.mode);
      const methods = await paypal.findEligibleMethods({ currencyCode: "EUR", countryCode: "FR", amount: amount.toFixed(2) });
      if (cancelled) return;

      const stop = async (text: string) => {
        setMessage(text);
        setState("ready");
        const orderId = await attempt.current;
        if (orderId) handlers.current.onAbort?.(orderId);
      };

      const options = {
        onApprove: async (data: { orderId: string }) => {
          const orderId = await attempt.current;
          if (!orderId) return;
          try {
            handlers.current.onDone(orderId, await capturePayPalOrder(orderId, data.orderId));
          } catch (error) {
            await stop(error instanceof Error ? error.message : "Le paiement n’a pas pu être confirmé.");
          }
        },
        onCancel: () => void stop("Paiement annulé. Aucun débit n’a été effectué."),
        onError: (error: { message?: string }) => void stop(error?.message ?? "PayPal a rencontré une erreur."),
      };

      const add = (tag: string, session: ReturnType<typeof paypal.createPayPalOneTimePaymentSession>, setup?: (button: HTMLElement) => void) => {
        const button = document.createElement(tag);
        setup?.(button);
        button.addEventListener("click", (event) => {
          event.preventDefault();
          const getOrderId = handlers.current.prepare();
          if (!getOrderId) return;
          setMessage(null);
          setState("paying");
          attempt.current = getOrderId().catch((error: unknown) => {
            setMessage(error instanceof Error ? error.message : "Impossible d’enregistrer la commande.");
            return null;
          });
          // The order promise is handed over at once: waiting first would get the PayPal window blocked.
          const order = attempt.current.then(async (orderId) => {
            if (!orderId) throw new Error("La commande n’a pas été enregistrée.");
            return { orderId: (await createPayPalOrder(orderId)).paypalOrderId };
          });
          session.start({ presentationMode: "auto" }, order).catch(async (error: unknown) => {
            const saved = await attempt.current;
            // Without a saved order, the reason is already shown by the form.
            if (saved) void stop(error instanceof Error ? error.message : "Impossible d’ouvrir PayPal.");
            else setState("ready");
          });
        });
        node.appendChild(button);
      };

      node.replaceChildren();
      if (methods.isEligible("paypal")) add("paypal-button", paypal.createPayPalOneTimePaymentSession(options));
      if (methods.isEligible("paylater")) {
        const details = methods.getDetails("paylater");
        add("paypal-pay-later-button", paypal.createPayLaterOneTimePaymentSession(options), (button) => {
          Object.assign(button, { productCode: details.productCode, countryCode: details.countryCode });
        });
      }
      setState(node.childElementCount ? "ready" : "unavailable");
    })().catch((error: unknown) => {
      if (cancelled) return;
      setMessage(error instanceof Error ? error.message : "PayPal est indisponible.");
      setState("unavailable");
    });

    return () => {
      cancelled = true;
      node.replaceChildren();
    };
  }, [amount]);

  return (
    <div className="space-y-3">
      {state === "loading" || state === "paying" ? (
        <p role="status" className={`flex items-center justify-center gap-2 text-sm! ${muted}`}>
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          {state === "loading" ? "Chargement de PayPal..." : "Paiement en cours..."}
        </p>
      ) : null}
      <div ref={host} className="flex flex-col gap-3 [&>*]:min-h-12 [&>*]:w-full" />
      {message ? <p role="alert" className={`text-center text-sm! ${onDark ? "rounded-xl bg-white px-3 py-2.5 font-semibold text-[#c4121f]" : "text-destructive"}`}>{message}</p> : null}
      {state === "unavailable" && !message ? (
        <p className={`text-center text-sm! ${muted}`}>PayPal n’est pas disponible pour cette commande.</p>
      ) : null}
    </div>
  );
}
