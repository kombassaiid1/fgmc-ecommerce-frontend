"use client";

import { useMemo } from "react";
import { Check, ChevronDown } from "lucide-react";
import { DropdownMenu } from "radix-ui";

import type { StatusOption } from "@/lib/use-order-states";
import { pmFonts } from "../products/fonts";

/**
 * An order's status as PrestaShop shows it in the order list: a label in the status color. Clicking it opens the
 * list of the statuses (alphabetical); choosing one changes the order.
 */
export function StatusPicker({
  value,
  options,
  disabled,
  label,
  onChange,
}: {
  value: string;
  options: StatusOption[];
  disabled?: boolean;
  label: string;
  onChange: (value: string) => void;
}) {
  const current = options.find((option) => option.value === value);
  const sorted = useMemo(() => [...options].sort((a, b) => a.label.localeCompare(b.label, "fr")), [options]);

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" className="or-status" aria-label={`${label} : ${value}`} disabled={disabled} style={{ backgroundColor: current?.backgroundColor ?? "#e5e7eb", color: current?.textColor ?? "#1f2937" }}>
          <span>{value}</span>
          <ChevronDown aria-hidden="true" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={`pm pm-menu br-sort-menu or-menu ${pmFonts}`} align="start" sideOffset={4}>
          <DropdownMenu.RadioGroup value={value} onValueChange={(next) => next !== value && onChange(next)}>
            {sorted.map((option) => (
              <DropdownMenu.RadioItem key={option.value} value={option.value}>
                <i aria-hidden="true" style={{ backgroundColor: option.backgroundColor }} />
                {option.label}
                <DropdownMenu.ItemIndicator className="br-sort-check">
                  <Check aria-hidden="true" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
