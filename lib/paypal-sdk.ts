/** PayPal JavaScript SDK v6, loaded once and only on pages that show PayPal. */

export type PayPalSession = {
  start: (options: { presentationMode: "auto" }, order: Promise<{ orderId: string }>) => Promise<void>;
};

type SessionOptions = {
  onApprove: (data: { orderId: string }) => Promise<void>;
  onCancel?: () => void;
  onError?: (error: { message?: string }) => void;
};

export type PayPalInstance = {
  findEligibleMethods: (query: { currencyCode: string; countryCode: string; amount: string }) => Promise<{
    isEligible: (method: "paypal" | "paylater") => boolean;
    getDetails: (method: "paylater") => { productCode: string; countryCode: string };
  }>;
  createPayPalOneTimePaymentSession: (options: SessionOptions) => PayPalSession;
  createPayLaterOneTimePaymentSession: (options: SessionOptions) => PayPalSession;
  createPayPalMessages: (options: { currencyCode: string }) => unknown;
};

declare global {
  interface Window {
    paypal?: { createInstance: (options: Record<string, unknown>) => Promise<PayPalInstance> };
  }
}

const SCRIPT: Record<"sandbox" | "live", string> = {
  sandbox: "https://www.sandbox.paypal.com/web-sdk/v6/core",
  live: "https://www.paypal.com/web-sdk/v6/core",
};

let instance: { key: string; promise: Promise<PayPalInstance> } | null = null;

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    if (window.paypal) return resolve();
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new Error("PayPal ne répond pas. Vérifiez votre connexion."));
    };
    document.head.appendChild(script);
  });
}

export function getPayPalInstance(clientId: string, mode: "sandbox" | "live") {
  const key = `${mode}:${clientId}`;
  if (instance?.key !== key) {
    const promise = loadScript(SCRIPT[mode]).then(() =>
      window.paypal!.createInstance({
        clientId,
        components: ["paypal-payments", "paypal-messages"],
        pageType: "checkout",
        locale: "fr-FR",
      }),
    );
    instance = { key, promise };
    // A failed load can be tried again.
    promise.catch(() => {
      instance = null;
    });
  }
  return instance.promise;
}
