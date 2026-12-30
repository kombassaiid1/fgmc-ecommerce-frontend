"use client";

import { useEffect, useState } from "react";
import { getProductHistory, type ProductHistory } from "@/lib/api/products";

const when = (value: string) =>
  new Date(value).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });

/** Above this a value is cut until « Voir plus » is pressed (the margin avoids hiding only a few letters). */
const SHORT = 160;
const isLong = (text: string) => text.length > SHORT + 20;

function Change({ change }: { change: { field: string; before: string; after: string } }) {
  const [open, setOpen] = useState(false);
  const show = (text: string) => (open || !isLong(text) ? text : `${text.slice(0, SHORT)}…`);
  return (
    <div>
      <dt>{change.field}</dt>
      <dd>
        <del>{show(change.before)}</del>
        <span aria-hidden="true">→</span>
        <span className="visually-hidden">devient</span>
        <ins>{show(change.after)}</ins>
        {isLong(change.before) || isLong(change.after) ? (
          <button type="button" className="pm-link" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
            {open ? "Voir moins" : "Voir plus"}
          </button>
        ) : null}
      </dd>
    </div>
  );
}

/** Who created the product, who changed it, and what they changed. */
export function HistoryTab({ productId }: { productId: string }) {
  const [history, setHistory] = useState<ProductHistory | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getProductHistory(productId)
      .then((found) => {
        if (active) setHistory(found);
      })
      .catch((loadError) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Impossible de charger l’historique.");
      });
    return () => {
      active = false;
    };
  }, [productId]);

  if (error) return <p className="pm-alert" role="alert">{error}</p>;
  if (!history) return <section className="pe-card"><p role="status">Chargement…</p></section>;

  return (
    <section className="pe-card pe-history">
      <h2>Historique</h2>
      <ol>
        {history.entries.map((entry) => (
          <li key={entry.id}>
            <p>
              <strong>{entry.user}</strong> a modifié le produit
              <time dateTime={entry.at}>{when(entry.at)}</time>
            </p>
            {entry.changes === null ? (
              <span className="pm-muted">Détail des champs non enregistré.</span>
            ) : entry.changes.length === 0 ? (
              <span className="pm-muted">Enregistré sans changement.</span>
            ) : (
              <dl>
                {entry.changes.map((change) => (
                  <Change key={change.field} change={change} />
                ))}
              </dl>
            )}
          </li>
        ))}
        <li>
          <p>
            {history.createdBy ? (
              <>
                <strong>{history.createdBy}</strong> a créé le produit
              </>
            ) : history.fromPrestashop ? (
              "Produit importé de PrestaShop"
            ) : (
              "Produit créé (auteur non enregistré)"
            )}
            <time dateTime={history.createdAt}>{when(history.createdAt)}</time>
          </p>
        </li>
      </ol>
    </section>
  );
}
