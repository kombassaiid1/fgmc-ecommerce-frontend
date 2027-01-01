import { formatEuro } from "@/components/puck-blocks/daily-offers/offers";

export const CHEQUE_PAYEE = "FRANCE GENERALE MACHINES A COUDRE";
export const CHEQUE_ADDRESS = ["13 Chemin du génie", "69200 VENISSIEUX", "FRANCE"];

/** What to write on the cheque and where to post it, laid out like the cheque itself. */
export function ChequeInstructions({ amount }: { amount: number }) {
  const rows: [string, React.ReactNode][] = [
    ["Montant", <strong key="amount" className="text-base font-semibold tabular-nums">{formatEuro(amount)} TTC</strong>],
    ["Bénéficiaire", CHEQUE_PAYEE],
    ["Envoyez votre chèque à cette adresse", <address key="address" className="not-italic">{CHEQUE_ADDRESS.map((line) => <span key={line} className="block">{line}</span>)}</address>],
  ];
  return (
    <div className="text-left">
      <p className="text-sm leading-6 text-muted-foreground">Veuillez nous envoyer votre chèque en suivant ces indications :</p>
      <dl className="mt-2 divide-y divide-dashed divide-border rounded-lg border border-border bg-background px-3 text-sm leading-6 text-foreground">
        {rows.map(([term, detail]) => (
          <div key={term} className="grid gap-x-4 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
            <dt className="text-muted-foreground">{term}</dt>
            <dd className="font-medium">{detail}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
