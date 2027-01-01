import { apiRequest } from "@/lib/api/http-client";

export type BankTransferDetails = { configured: boolean; holder: string; iban: string; bic: string; bankDetails: string };

export function getBankTransferDetails() {
  return apiRequest<BankTransferDetails>({ path: "/integrations/bank-transfer/public-config", method: "GET" });
}
