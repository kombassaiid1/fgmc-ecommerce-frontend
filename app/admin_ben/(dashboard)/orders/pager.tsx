import { Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { DropdownMenu } from "radix-ui";

import { pmFonts } from "../products/fonts";

const SIZES = [10, 20, 50, 100];

/** The first page, the last and those around the current one; "gap-…" marks skipped pages. */
function pageNumbers(current: number, total: number): Array<number | "gap-start" | "gap-end"> {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  // Always seven slots, so the buttons do not move under the pointer from one page to the next.
  const start = Math.max(2, Math.min(current - 1, total - 4));
  const end = Math.min(total - 1, Math.max(current + 1, 5));
  const pages: Array<number | "gap-start" | "gap-end"> = [1];
  if (start > 2) pages.push(start === 3 ? 2 : "gap-start");
  for (let number = start; number <= end; number += 1) pages.push(number);
  if (end < total - 1) pages.push(end === total - 2 ? total - 1 : "gap-end");
  pages.push(total);
  return pages;
}

/** Under a list: which rows are shown, the pages, and how many rows a page holds. */
export function Pager({ page, totalPages, total, pageSize, onChange, onPageSize }: { page: number; totalPages: number; total: number; pageSize: number; onChange: (page: number) => void; onPageSize: (size: number) => void }) {
  if (total === 0) return null;
  const first = Math.min((page - 1) * pageSize + 1, total);
  return (
    <div className="or-paging">
      <p>
        {first.toLocaleString("fr-FR")}–{Math.min(page * pageSize, total).toLocaleString("fr-FR")} sur {total.toLocaleString("fr-FR")}
      </p>
      <nav className="or-pager" aria-label="Pages">
      <button type="button" aria-label="Page précédente" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        <ChevronLeft aria-hidden="true" />
      </button>
      {pageNumbers(page, totalPages).map((entry) =>
        typeof entry === "number" ? (
          <button key={entry} type="button" aria-label={`Page ${entry}`} aria-current={entry === page ? "page" : undefined} onClick={() => entry !== page && onChange(entry)}>
            {entry}
          </button>
        ) : (
          <span key={entry} aria-hidden="true">…</span>
        ),
      )}
      <button type="button" aria-label="Page suivante" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        <ChevronRight aria-hidden="true" />
      </button>
      </nav>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button type="button" className="br-sort">
            {pageSize} par page
            <ChevronDown className="br-sort-chevron" aria-hidden="true" />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className={`pm pm-menu br-sort-menu ${pmFonts}`} align="end" side="top" sideOffset={6}>
            <DropdownMenu.RadioGroup value={String(pageSize)} onValueChange={(value) => onPageSize(Number(value))}>
              {SIZES.map((size) => (
                <DropdownMenu.RadioItem key={size} value={String(size)}>
                  {size} par page
                  <DropdownMenu.ItemIndicator className="br-sort-check">
                    <Check aria-hidden="true" />
                  </DropdownMenu.ItemIndicator>
                </DropdownMenu.RadioItem>
              ))}
            </DropdownMenu.RadioGroup>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}
