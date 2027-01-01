import { cn } from "@/lib/utils";
import { PaymentMarks, type PaymentMethodMarks } from "./payment-marks";

export type PaymentChoice = {
  value: string;
  marks: PaymentMethodMarks;
  label: string;
  hint: string;
  badge?: string;
  /** What the buyer needs to know once this one is picked. */
  detail?: React.ReactNode;
};

/**
 * The ways to pay as one list: a radio, the name, its logos on the right.
 * The picked row is stitched and opens its own details, so they are never
 * read as belonging to another choice.
 */
export function PaymentChoices({
  name,
  value,
  onChange,
  options,
}: {
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: PaymentChoice[];
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">Mode de paiement</legend>
      <div className="divide-y divide-dashed divide-border overflow-hidden rounded-xl border border-border bg-background">
        {options.map((option) => {
          const selected = option.value === value;
          const id = `${name}-${option.value}`;
          return (
            <div key={option.value} className={cn("relative transition-colors duration-200 motion-reduce:transition-none", selected ? "bg-primary/5" : "hover:bg-muted/50")}>
              {selected ? <span aria-hidden="true" className="pointer-events-none absolute inset-1 rounded-lg border border-dashed border-primary" /> : null}
              <label
                htmlFor={id}
                className="flex min-h-16 cursor-pointer items-center gap-3 px-4 py-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-primary">
                <input id={id} type="radio" name={name} value={option.value} checked={selected} onChange={() => onChange(option.value)} className="size-4 shrink-0 accent-primary" />
                <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-base font-semibold leading-tight">{option.label}</span>
                      {option.badge ? <span className="rounded-sm bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-900">{option.badge}</span> : null}
                    </span>
                    <span className="block text-xs leading-5 text-muted-foreground">{option.hint}</span>
                  </span>
                  <PaymentMarks method={option.marks} />
                </span>
              </label>
              {selected && option.detail ? (
                <div className="relative space-y-2 px-4 pb-4 text-sm! leading-6 text-muted-foreground sm:pl-11">{option.detail}</div>
              ) : null}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
