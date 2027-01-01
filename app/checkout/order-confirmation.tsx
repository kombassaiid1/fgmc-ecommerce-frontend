"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, Copy, Loader2, Mail } from "lucide-react";

import { OrderSteps } from "@/components/cart/order-steps";
import { BANK_TRANSFER_MESSAGE, bankRows, useBankTransferDetails } from "@/components/payments/bank-instructions";
import { CHEQUE_ADDRESS, CHEQUE_PAYEE } from "@/components/payments/cheque-instructions";
import { formatEuro } from "@/components/puck-blocks/daily-offers/offers";
import { getOrder, type PublicOrder } from "@/lib/api/orders";
import { PAYMENT_LABELS } from "@/lib/payment-label";

/** Writes the order into the address (`?ref=`), so that a reload shows its confirmation again. */
export function keepOrderInAddress(orderId: string) {
  window.history.replaceState(null, "", `?ref=${encodeURIComponent(orderId)}`);
}

const card = "overflow-hidden rounded-2xl bg-white text-[#0f1f45] shadow-[0_0_0_1px_#d5deee,0_24px_48px_-36px_rgba(15,31,69,0.55)]";
const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";
const button = `inline-flex min-h-11 items-center justify-center rounded-full px-7 text-sm font-semibold transition-colors duration-200 ${focus}`;
const primary = `${button} bg-[#153675] text-white hover:bg-[#0f1f45]`;
const secondary = `${button} border border-[#b4c2dc] hover:bg-[#f2f5fa]`;

function CopyButton({ text, label, className }: { text: string; label: string; className: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors duration-200 ${focus} ${className}`}
      onClick={() => {
        navigator.clipboard
          .writeText(text)
          .then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
          })
          .catch(() => {});
      }}>
      {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
      <span aria-live="polite">{copied ? "Copié" : label}</span>
    </button>
  );
}

/** What is left to do for a cheque order: the cheque filled in as it should be, then the envelope. */
function ChequeToSend({ amount }: { amount: number }) {
  return (
    <section aria-labelledby="cheque-title">
      <h2 id="cheque-title" className="text-lg! font-semibold! leading-tight">Il reste à nous envoyer votre chèque</h2>

      <div className="relative mt-3 rounded-xl border border-[#b4c2dc] bg-[#f4f7fd] p-4 after:pointer-events-none after:absolute after:inset-1.5 after:rounded-lg after:border after:border-dashed after:border-[#b4c2dc]">
        <dl className="relative z-10 flex flex-col-reverse gap-3 px-1 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 flex-1 border-b border-[#0f1f45]/30 pb-1">
            <dt className="text-xs text-[#5b6b8a]">À l’ordre de</dt>
            <dd className="text-base font-semibold leading-snug">{CHEQUE_PAYEE}</dd>
          </div>
          <div className="shrink-0 self-start rounded-md border-2 border-[#0f1f45] bg-white px-4 py-1.5 sm:self-auto">
            <dt className="sr-only">Montant</dt>
            <dd className="text-2xl font-semibold leading-none tabular-nums">
              {formatEuro(amount)} <span className="text-xs font-semibold">TTC</span>
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Mail className="mt-1 size-5 shrink-0 text-[#153675]" aria-hidden="true" />
          <div className="text-sm leading-6">
            <p className="text-[#5b6b8a]">Postez-le à cette adresse</p>
            <address className="font-semibold not-italic">
              {CHEQUE_ADDRESS.map((line) => (
                <span key={line} className="block">{line}</span>
              ))}
            </address>
          </div>
        </div>
        <CopyButton text={[CHEQUE_PAYEE, ...CHEQUE_ADDRESS].join("\n")} label="Copier l’adresse" className="border border-[#b4c2dc] hover:bg-[#f2f5fa]" />
      </div>
    </section>
  );
}

/** What is left to do for a transfer order: the account to pay, and the reference to quote. */
function TransferToMake({ amount, reference }: { amount: number; reference: string }) {
  const details = useBankTransferDetails();
  return (
    <section aria-labelledby="transfer-title">
      <h2 id="transfer-title" className="text-lg! font-semibold! leading-tight">Il reste à effectuer votre virement</h2>
      <p className="mt-1 text-sm leading-6 text-[#5b6b8a]">{BANK_TRANSFER_MESSAGE}</p>
      <p className="mt-1 text-sm leading-6 text-[#5b6b8a]">
        <strong className="text-base font-semibold tabular-nums text-[#0f1f45]">{formatEuro(amount)} TTC</strong>, avec la référence {reference} en libellé.
      </p>
      {details ? (
        <>
          <dl className="mt-3 divide-y divide-dashed divide-[#b4c2dc] rounded-xl border border-[#b4c2dc] bg-[#f4f7fd] px-4 text-sm leading-6">
            {bankRows(details).map(([term, value]) => (
              <div key={term} className="grid gap-x-4 py-2 sm:grid-cols-[5rem_minmax(0,1fr)]">
                <dt className="text-[#5b6b8a]">{term}</dt>
                <dd className="whitespace-pre-line break-words font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 flex justify-end">
            <CopyButton text={details.iban.replace(/ /g, "")} label="Copier l’IBAN" className="border border-[#b4c2dc] hover:bg-[#f2f5fa]" />
          </div>
        </>
      ) : null}
    </section>
  );
}

export function OrderConfirmation({
  orderId,
  reference,
  chequeDue,
  bankDue = null,
  children,
}: {
  orderId: string;
  reference: string;
  /** What to write on the cheque, for an order paid that way. */
  chequeDue: number | null;
  /** What to transfer, for an order paid that way. */
  bankDue?: number | null;
  /** Notices about this order, such as a payment that has not gone through. */
  children?: React.ReactNode;
}) {
  return (
    <main className="bg-[#f2f5fa] px-4 py-6">
      <div className="mx-auto max-w-xl">
        <div className="mb-4 flex justify-center">
          <OrderSteps current={2} />
        </div>
        <div className={card}>
          <div className="flex flex-wrap items-center justify-between gap-4 bg-[#0f1f45] px-6 py-5 text-white">
            <div className="flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#ffd23f] text-[#0f1f45]">
                <Check className="size-6" strokeWidth={3} aria-hidden="true" />
              </span>
              <div>
                <h1 className="text-2xl! font-semibold! leading-tight text-white!">Commande confirmée</h1>
                <p className="text-sm! text-white/75">Elle est bien enregistrée.</p>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-full border border-dashed border-white/40 py-1 pl-4 pr-1">
              <p className="text-sm! font-semibold tabular-nums">
                <span className="sr-only">Référence : </span>
                {reference}
              </p>
              <CopyButton text={reference} label="Copier" className="bg-white/10 hover:bg-white/20" />
            </div>
          </div>
          <div className="space-y-4 px-6 py-5">
            {chequeDue !== null ? <ChequeToSend amount={chequeDue} /> : null}
            {bankDue !== null ? <TransferToMake amount={bankDue} reference={reference} /> : null}
            {children}
            <div className={`flex flex-col gap-2 sm:flex-row sm:justify-end ${chequeDue !== null || bankDue !== null ? "border-t border-dashed border-[#d5deee] pt-4" : ""}`}>
              <Link href={`/mon-compte/commandes?order=${encodeURIComponent(orderId)}`} className={secondary}>Voir ma commande</Link>
              <Link href="/categorie-produit" className={primary}>Continuer mes achats</Link>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

/** The confirmation read back from the order named in the address. */
export function OrderConfirmationFromAddress({ orderId }: { orderId: string }) {
  const [order, setOrder] = useState<PublicOrder | null>(null);
  const [failed, setFailed] = useState(false);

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

  if (!order) {
    return (
      <main className="bg-[#f2f5fa] px-4 py-10 text-[#0f1f45]">
        <div className={`mx-auto max-w-md px-6 py-10 text-center ${card}`}>
          {failed ? (
            <>
              <p role="alert" className="text-base! leading-6">Impossible d&apos;afficher cette commande. Rechargez la page, ou retrouvez-la dans votre compte.</p>
              <Link href="/mon-compte" className={`mt-6 ${primary}`}>Mon compte</Link>
            </>
          ) : (
            <p role="status" className="flex items-center justify-center gap-2 text-base!">
              <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Chargement de votre commande…
            </p>
          )}
        </div>
      </main>
    );
  }

  return (
    <OrderConfirmation
      orderId={order.id}
      reference={order.reference ?? order.id}
      chequeDue={order.paymentType === PAYMENT_LABELS.cheque && !order.paid ? order.total : null}
      bankDue={order.paymentType === PAYMENT_LABELS.bank && !order.paid ? order.total : null}>
      {order.paymentMethod === "En_ligne" && !order.paid ? (
        <p className="text-sm leading-6 text-[#5b6b8a]">Le paiement en ligne n&apos;est pas encore confirmé.</p>
      ) : null}
    </OrderConfirmation>
  );
}
