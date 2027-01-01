import type { Metadata } from "next";

import { CheckoutClient } from "./checkout-client";
import { StripeReturn } from "./stripe-return";
import { PayPalPayment } from "./paypal-payment";
import { OrderConfirmationFromAddress } from "./order-confirmation";

export const metadata: Metadata = {
  title: "Commande",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const paidOrderId = first(params.stripe_order);
  const sessionId = first(params.session_id);
  const cancelledOrderId = first(params.stripe_cancelled);
  // The link the shop e-mails for an order it placed on the customer's behalf.
  const dueOrderId = first(params.stripe_pay);

  const paypalOrderId = first(params.paypal_pay);
  // Written into the address once an order is placed.
  const placedOrderId = first(params.ref);

  if (paypalOrderId) {
    return <PayPalPayment key={paypalOrderId} orderId={paypalOrderId} />;
  }
  if (paidOrderId && sessionId) {
    return <StripeReturn kind="paid" orderId={paidOrderId} sessionId={sessionId} />;
  }
  if (cancelledOrderId) {
    return <StripeReturn kind="cancelled" orderId={cancelledOrderId} />;
  }
  if (dueOrderId) {
    return <StripeReturn kind="due" orderId={dueOrderId} />;
  }
  if (placedOrderId) {
    return <OrderConfirmationFromAddress key={placedOrderId} orderId={placedOrderId} />;
  }
  return <CheckoutClient />;
}
