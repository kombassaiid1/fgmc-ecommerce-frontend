"use client";

import { Bell, Minus, Plus } from "lucide-react";

import { STOCK_STATUS_OPTIONS, isBlockedStatus, isOnOrderStatus, isUnavailableStatus } from "@/lib/stock-status";

type QtyFields = {
  qty: string;
  lowStockThreshold: string;
  stockStatus: string;
  allowBackorders: string;
};

const STATUS_HELP: Record<string, string> = {
  instock: "Vendu depuis le stock",
  outofstock: "Plus de pièces",
  onbackorder: "Commandable à 0",
  preorder: "Commandable à 0",
  restocking: "Retour attendu",
  discontinued: "N’est plus vendu",
  undeliverable: "Commande impossible",
  nolongermade: "Fabrication arrêtée",
  sold: "Article déjà vendu",
};

// The same values as the checkout (backend, orders/order-pricing.ts).
const BACKORDER_YES = ["yes", "notify", "true", "1"];

const count = (value: string) => {
  const parsed = value.trim() === "" ? NaN : Number.parseInt(value.replace(/[^0-9-]/g, ""), 10);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : null;
};

/** « Quantités » : how many are on the shelf, and what happens when there are none. */
export function QtyTab({ form, onField }: { form: QtyFields; onField: (field: keyof QtyFields, value: string) => void }) {
  const qty = count(form.qty);
  const threshold = count(form.lowStockThreshold) ?? 0;
  const backorders = BACKORDER_YES.includes(form.allowBackorders.trim().toLowerCase());
  const onOrder = isOnOrderStatus(form.stockStatus);
  // A quantity above zero counts before the status, as at checkout.
  const blocked = isBlockedStatus(form.stockStatus);
  const orderable = !blocked && (backorders || onOrder || (qty === null ? !isUnavailableStatus(form.stockStatus) : qty > 0));
  const low = qty !== null && qty > 0 && qty <= threshold;

  const step = (by: number) => onField("qty", String(Math.max(0, (qty ?? 0) + by)));

  return (
    <div className="pe-grid">
      <div className="pe-column">
        <section className="pe-card">
          <h2>Stock</h2>
          <div className="pm-field">
            <label htmlFor="pe-qty">Quantité en stock</label>
            <div className="pe-stepper">
              <button type="button" className="pm-btn" aria-label="Retirer une unité" disabled={!qty} onClick={() => step(-1)}>
                <Minus aria-hidden="true" />
              </button>
              <input id="pe-qty" type="text" className="pm-input" inputMode="numeric" autoComplete="off" value={form.qty} onChange={(event) => onField("qty", event.target.value)} />
              <button type="button" className="pm-btn" aria-label="Ajouter une unité" onClick={() => step(1)}>
                <Plus aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="pe-alert-rule">
            <Bell aria-hidden="true" />
            <div>
              <label htmlFor="pe-threshold">Alerte stock bas</label>
              <p>
                Me prévenir quand il reste
                <input
                  id="pe-threshold"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={form.lowStockThreshold}
                  onChange={(event) => onField("lowStockThreshold", event.target.value)}
                />
                {threshold > 1 ? "pièces" : "pièce"} ou moins.
              </p>
              <small>{threshold > 0 ? "Le produit sera signalé sur le tableau de bord." : "Alerte désactivée : indiquez au moins 1."}</small>
            </div>
          </div>
        </section>

        <p className={orderable ? (low ? "pe-state is-low" : "pe-state is-ok") : "pe-state is-off"} role="status">
          <strong>{orderable ? "Les clients peuvent commander." : "Les clients ne peuvent pas commander."}</strong>
          <span>
            {!orderable
              ? blocked
                ? `« ${STOCK_STATUS_OPTIONS.find((o) => o.value === form.stockStatus)?.label} » bloque la commande, même avec du stock.`
                : "Ajoutez du stock, ou acceptez les commandes sans stock."
              : low
                ? "Le stock est bas."
                : backorders || onOrder
                  ? "Même sans stock."
                  : "Dans la limite du stock."}
          </span>
        </p>
      </div>

      <div className="pe-column">
        <section className="pe-card">
          <h2>Disponibilité</h2>
          <div className="pe-modes" role="radiogroup" aria-label="Statut du stock">
            {STOCK_STATUS_OPTIONS.map(({ value, label }) => (
              <label key={value} className={form.stockStatus === value ? "is-on" : undefined}>
                <input type="radio" name="stock-status" checked={form.stockStatus === value} onChange={() => onField("stockStatus", value)} />
                <strong>{label}</strong>
                <small>{STATUS_HELP[value]}</small>
              </label>
            ))}
          </div>
          <button type="button" role="switch" aria-checked={backorders} className="pm-switch" onClick={() => onField("allowBackorders", backorders ? "no" : "yes")}>
            <span aria-hidden="true" />
            Accepter les commandes sans stock
          </button>
        </section>
      </div>
    </div>
  );
}
