"use client";

import { useEffect, useState } from "react";
import { BlockStack, Text } from "@shopify/polaris";

/** 4,2 s, 42 s, 3 min 05 s or 2 h 10 min. */
export function formatDuration(ms: number) {
  if (ms < 10_000) return `${(ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s`;
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s`;
  return `${Math.floor(seconds / 3600)} h ${String(Math.floor((seconds % 3600) / 60)).padStart(2, "0")} min`;
}

export type RunningImport = { id: string; title: string; startedAt: number };

/** Time spent and left for a running import, and the seconds of each product being imported. */
export function ImportTimer({ startedAt, running, done, total }: { startedAt: number; running: RunningImport[]; done: number; total: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const elapsed = Math.max(0, now - startedAt);
  // From the pace so far, so it gets more accurate as products finish.
  const left = done ? (elapsed / done) * (total - done) : null;

  return (
    <BlockStack gap="100">
      <Text as="p" variant="bodySm" numeric>
        {`Temps écoulé : ${formatDuration(elapsed)} · Temps restant : ${left === null ? "calcul en cours…" : `environ ${formatDuration(left)}`}`}
      </Text>
      {running.map((product) => (
        <Text as="p" variant="bodySm" tone="subdued" numeric key={product.id}>
          {`${product.title} (ID ${product.id}) : ${formatDuration(Math.max(0, now - product.startedAt))}`}
        </Text>
      ))}
    </BlockStack>
  );
}
