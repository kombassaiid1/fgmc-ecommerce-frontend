import { Button, InlineStack, Text } from "@shopify/polaris";
import { ChevronLeftIcon, ChevronRightIcon } from "@shopify/polaris-icons";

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

export function NumberedPager({
  label,
  page,
  totalPages,
  onChange,
}: {
  /** What is paged: "Dossiers", "Fichiers". */
  label: string;
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  return (
    <nav aria-label={`Pages de ${label.toLowerCase()}`}>
      <InlineStack align="center" blockAlign="center" gap="100">
        <Text as="span" variant="bodySm" tone="subdued">{`${label} :`}</Text>
        <Button icon={ChevronLeftIcon} accessibilityLabel="Page précédente" disabled={page <= 1} onClick={() => onChange(page - 1)} />
        {pageNumbers(page, totalPages).map((entry) =>
          typeof entry === "number" ? (
            <Button
              key={entry}
              variant={entry === page ? "primary" : "tertiary"}
              accessibilityLabel={entry === page ? `Page ${entry}, page actuelle` : `Page ${entry}`}
              onClick={() => {
                if (entry !== page) onChange(entry);
              }}
            >
              {String(entry)}
            </Button>
          ) : (
            <span key={entry} aria-hidden="true">…</span>
          ),
        )}
        <Button icon={ChevronRightIcon} accessibilityLabel="Page suivante" disabled={page >= totalPages} onClick={() => onChange(page + 1)} />
      </InlineStack>
    </nav>
  );
}
