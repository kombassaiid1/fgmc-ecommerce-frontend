"use client";

import { useState } from "react";
import { PiCheckBold as Check, PiMinusBold as Minus, PiPlusBold as Plus } from "react-icons/pi";

import { getImageUrl } from "@/lib/api";
import type { CategoryFilterTerm } from "@/lib/category-catalog-api";
import { cn } from "@/lib/utils";

/** Swatches shown before « Tout afficher » (three rows of four). */
const COLLAPSED = 12;

type Props = {
  terms: CategoryFilterTerm[];
  selected: Set<string> | undefined;
  onChange: (slug: string, checked: boolean) => void;
};

/** The colour filter as a grid of round swatches with their names. */
export function ColorSwatchList({ terms, selected, onChange }: Props) {
  const [expanded, setExpanded] = useState(false);
  // Terms with a swatch come first: many are only a thread number, with no colour to show.
  const hasSwatch = (term: CategoryFilterTerm) => Number(Boolean(term.swatchColor || term.swatchImage));
  const ordered = [...terms].sort((a, b) => hasSwatch(b) - hasSwatch(a));
  // A ticked colour stays visible when the list is folded again.
  const shown = expanded ? ordered : ordered.filter((term, index) => index < COLLAPSED || selected?.has(term.slug));

  return (
    <>
      <ul className="grid grid-cols-4 gap-x-1 gap-y-3">
        {shown.map((term) => {
          const checked = selected?.has(term.slug) ?? false;
          return (
            <li key={term.slug} className="min-w-0">
              <button
                type="button"
                aria-pressed={checked}
                title={term.name}
                onClick={() => onChange(term.slug, !checked)}
                className="group flex w-full cursor-pointer flex-col items-center gap-1.5 rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--cat-royal)]">
                <span
                  aria-hidden
                  className={cn(
                    "relative grid size-11 place-items-center rounded-full border border-black/15 bg-cover bg-center transition-shadow duration-150 group-hover:shadow-[0_0_0_2px_#fff,0_0_0_3px_var(--cat-line)]",
                    checked && "shadow-[0_0_0_2px_#fff,0_0_0_4px_var(--cat-royal)] group-hover:shadow-[0_0_0_2px_#fff,0_0_0_4px_var(--cat-royal)]",
                  )}
                  style={{
                    backgroundColor: term.swatchColor ?? "var(--cat-line)",
                    backgroundImage: term.swatchImage ? `url("${getImageUrl(term.swatchImage)}")` : undefined,
                  }}>
                  {checked && (
                    // White disc so the tick reads on every colour.
                    <span className="grid size-5 place-items-center rounded-full bg-white text-[var(--cat-royal)] shadow">
                      <Check className="size-3" />
                    </span>
                  )}
                </span>
                <span className={cn("w-full truncate text-center text-[13px] text-[var(--cat-ink)]", checked && "font-semibold")}>
                  {term.name}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {terms.length > COLLAPSED && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          className="mt-3 inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded text-[15px] font-semibold text-[var(--cat-royal)] hover:underline focus-visible:outline focus-visible:outline-2">
          {expanded ? <Minus className="size-3.5" aria-hidden /> : <Plus className="size-3.5" aria-hidden />}
          {expanded ? "Réduire" : "Tout afficher"}
        </button>
      )}
    </>
  );
}
