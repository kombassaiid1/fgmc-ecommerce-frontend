"use client";

import { useEffect, useState } from "react";

import { getBankTransferDetails, type BankTransferDetails } from "@/lib/api/bank-transfer";

export const BANK_TRANSFER_MESSAGE =
  "Il vous faudra transférer le montant de la facture sur notre compte bancaire. Vous recevrez votre confirmation de commande par e-mail, comprenant nos coordonnées bancaires et le numéro de commande. Les biens seront mis de côté 10 jours pour vous et nous traiterons votre commande dès la réception du paiement.";

/** The shop's account as saved in the admin module; null while loading, when unreachable or not filled in. */
export function useBankTransferDetails() {
  const [details, setDetails] = useState<BankTransferDetails | null>(null);
  useEffect(() => {
    let cancelled = false;
    getBankTransferDetails()
      .then((data) => {
        if (!cancelled && data.configured) setDetails(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return details;
}

export function bankRows(details: BankTransferDetails): [string, string][] {
  const rows: [string, string][] = [
    ["Titulaire", details.holder],
    ["IBAN", details.iban],
    ["BIC", details.bic],
    ["Banque", details.bankDetails],
  ];
  return rows.filter(([, value]) => value);
}
