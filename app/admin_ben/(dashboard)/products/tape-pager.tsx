"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

/** Page numbers to show: the first, the last and those around the current one; "gap-…" marks skipped pages. */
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

/** The pagination, drawn as a yellow measuring tape, with a box to jump straight to any page. */
export function TapePager({
  page,
  totalPages,
  disabled,
  onChange,
}: {
  page: number;
  totalPages: number;
  disabled: boolean;
  onChange: (page: number) => void;
}) {
  const jump = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const wanted = Number(new FormData(form).get("page"));
    if (Number.isInteger(wanted) && wanted >= 1) onChange(Math.min(wanted, totalPages));
    form.reset();
  };

  return (
    <div className="pm-pager">
    <nav className="pm-tape" aria-label="Pagination des produits">
      <button
        type="button"
        className="pm-tape-step"
        aria-label="Page précédente"
        disabled={disabled || page <= 1}
        onClick={() => onChange(page - 1)}
      >
        <ChevronLeft aria-hidden="true" />
      </button>
      {pageNumbers(page, totalPages).map((entry) =>
        typeof entry === "number" ? (
          <button
            key={entry}
            type="button"
            className="pm-tape-page"
            aria-label={`Page ${entry}`}
            aria-current={entry === page ? "page" : undefined}
            disabled={disabled}
            onClick={() => onChange(entry)}
          >
            {entry}
          </button>
        ) : (
          <span key={entry} className="pm-tape-gap" aria-hidden="true">
            …
          </span>
        ),
      )}
      <button
        type="button"
        className="pm-tape-step"
        aria-label="Page suivante"
        disabled={disabled || page >= totalPages}
        onClick={() => onChange(page + 1)}
      >
        <ChevronRight aria-hidden="true" />
      </button>
    </nav>
      {totalPages > 7 ? (
        <form className="pm-jump" onSubmit={jump}>
          <label>
            Aller à la page
            <input name="page" type="number" min={1} max={totalPages} className="pm-input" disabled={disabled} required />
          </label>
          <button type="submit" className="pm-btn" disabled={disabled}>
            Aller
          </button>
          <span className="pm-muted">sur {totalPages.toLocaleString("fr-FR")}</span>
        </form>
      ) : null}
    </div>
  );
}
