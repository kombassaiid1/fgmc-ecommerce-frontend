const STEPS = ["Panier", "Livraison et paiement", "Confirmation"];

/** Where the customer is on the way to the order, as three knots on one stitched thread. */
export function OrderSteps({ current }: { current: number }) {
  return (
    <ol aria-label="Étapes de la commande" className="flex items-center gap-2 text-xs font-medium text-[#5b6b8a]">
      {STEPS.map((step, index) => (
        <li key={step} aria-current={index === current ? "step" : undefined} className="flex items-center gap-2">
          {index > 0 ? <span aria-hidden="true" className="w-5 border-t-2 border-dashed border-[#b4c2dc] sm:w-10" /> : null}
          <span
            className={`grid size-6 place-items-center rounded-full text-[11px] tabular-nums ${
              index === current
                ? "bg-[#d6202e] text-white ring-4 ring-[#d6202e]/15"
                : index < current
                  ? "bg-[#153675] text-white"
                  : "border border-[#b4c2dc] bg-white"
            }`}>
            {index + 1}
          </span>
          <span className={index === current ? "font-semibold text-[#0f1f45]" : "max-sm:sr-only"}>{step}</span>
        </li>
      ))}
    </ol>
  );
}
