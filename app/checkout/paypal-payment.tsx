"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Clock3, Wallet } from "lucide-react";

import { PayPalButtons } from "@/components/payments/paypal-buttons";
import { Button } from "@/components/ui/button";
import { getOrder, type PublicOrder } from "@/lib/api/orders";
import { PaidReceipt } from "./stripe-return";

const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });

type Result = { paid: boolean; pending: boolean; mode: "sandbox" | "live" };

export function PayPalPayment({ orderId, initialResult = null }: { orderId: string; initialResult?: Result | null }) {
  const [order, setOrder] = useState<PublicOrder | null>(null);
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState<Result | null>(initialResult);

  useEffect(() => {
    let cancelled = false;
    getOrder(orderId)
      .then((data) => {
        if (!cancelled) setOrder(data);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [orderId]);

  if (result?.paid) {
    return <PaidReceipt orderId={orderId} order={order} testMode={result.mode === "sandbox"} method="PayPal" />;
  }

  const pending = result?.pending;
  const alreadyPaid = order?.paymentStatus === "Payé";
  const title = pending ? "Paiement en cours de vérification" : alreadyPaid ? "Commande déjà réglée" : "Payez avec PayPal";
  const text = pending
    ? "PayPal vérifie votre paiement. Votre commande sera confirmée dès sa validation : inutile de payer à nouveau."
    : alreadyPaid
      ? "Le règlement de cette commande a bien été reçu."
      : "En une fois, ou en 4X si votre achat est éligible. Votre commande est enregistrée et attend son règlement.";

  return (
    <main className="min-h-[calc(100dvh-5rem)] bg-muted px-4 py-12 text-foreground">
      <div className="mx-auto max-w-xl overflow-hidden rounded-xl border border-border bg-background">
        <div className="flex flex-col items-center px-6 pt-10 pb-8 text-center">
          <div aria-hidden="true" className="grid size-14 place-items-center rounded-full bg-primary/10 text-primary">
            {pending ? <Clock3 className="size-7" /> : <Wallet className="size-7" />}
          </div>
          <h1 className="mt-5! text-3xl! font-bold!" role="status">{title}</h1>
          <p className="mt-2! max-w-sm text-sm! leading-6 text-muted-foreground">{text}</p>
          <p className="mt-5! rounded-md bg-muted px-4 py-2 text-sm! font-semibold!">
            Commande n° {order?.reference ?? orderId.slice(-8)}
            {order ? ` · ${euro.format(order.total)}` : ""}
          </p>
          {failed ? <p role="alert" className="mt-4! text-sm! text-destructive">Commande introuvable.</p> : null}
        </div>
        <div className="space-y-3 border-t border-dashed border-border px-6 py-5">
          {order && !alreadyPaid && !pending ? <PayPalButtons amount={order.total} prepare={() => async () => orderId} onDone={(_, next) => setResult(next)} /> : null}
          <Button asChild variant="outline" className="h-12 w-full">
            <Link href="/">Continuer mes achats</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
