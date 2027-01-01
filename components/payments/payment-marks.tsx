import { PenLine } from "lucide-react";
import { SiKlarna, SiMastercard, SiPaypal, SiSepa, SiVisa } from "react-icons/si";

export type PaymentMethodMarks = "card" | "paypal" | "bank" | "cheque" | "klarna" | "alma";

// Each brand keeps its own colour, on white so that it reads the same when the choice is selected.
const chip = "grid h-6 min-w-10 place-items-center rounded border border-border bg-white px-1.5";

/** The logos shown under a payment choice. */
export function PaymentMarks({ method }: { method: PaymentMethodMarks }) {
  if (method === "card") {
    return (
      <span className="flex flex-wrap gap-1.5" role="img" aria-label="CB, Visa, Mastercard">
        <span className={`${chip} text-xs font-bold text-[#1b4a7a]`}>CB</span>
        <span className={chip}><SiVisa className="size-7 text-[#1434cb]" /></span>
        <span className={chip}><SiMastercard className="size-5 text-[#eb001b]" /></span>
      </span>
    );
  }
  if (method === "paypal") {
    return (
      <span className="flex" role="img" aria-label="PayPal">
        <span className={`${chip} grid-flow-col gap-1 text-xs font-bold italic text-[#003087]`}>
          <SiPaypal className="size-3.5" />
          PayPal
        </span>
      </span>
    );
  }
  if (method === "klarna") {
    return (
      <span className="flex" role="img" aria-label="Klarna">
        <span className={`${chip} bg-[#ffa8cd]! text-[#17120f]`}><SiKlarna className="size-6" /></span>
      </span>
    );
  }
  if (method === "alma") {
    return (
      <span className="flex" role="img" aria-label="Alma">
        <span className={`${chip} text-sm font-bold lowercase text-[#fa5022]`}>alma</span>
      </span>
    );
  }
  if (method === "cheque") {
    return (
      <span className="flex" aria-hidden="true">
        <span className={`${chip} text-[#003087]`}><PenLine className="size-4" /></span>
      </span>
    );
  }
  return (
    <span className="flex" role="img" aria-label="Virement SEPA">
      <span className={chip}><SiSepa className="size-8 text-[#2350a9]" /></span>
    </span>
  );
}
