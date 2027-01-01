import { apiRequest } from "./http-client";

export type PayPalPublicConfig = {
  enabled: boolean;
  mode: "sandbox" | "live";
  clientId: string | null;
};

export function getPayPalPublicConfig() {
  return apiRequest<PayPalPublicConfig>({ path: "/integrations/paypal/public-config", method: "GET" });
}

/** Opens a PayPal order for a shop order saved with paymentMethod "En_ligne". */
export function createPayPalOrder(orderId: string) {
  return apiRequest<{ paypalOrderId: string; mode: "sandbox" | "live" }>({
    path: "/integrations/paypal/orders",
    method: "POST",
    body: JSON.stringify({ orderId }),
  });
}

export function capturePayPalOrder(orderId: string, paypalOrderId: string) {
  return apiRequest<{ orderId: string; paid: boolean; pending: boolean; mode: "sandbox" | "live" }>({
    path: "/integrations/paypal/capture",
    method: "POST",
    body: JSON.stringify({ orderId, paypalOrderId }),
  });
}
