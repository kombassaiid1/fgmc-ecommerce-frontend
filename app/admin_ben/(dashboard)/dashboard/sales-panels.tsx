"use client";

import Link from "next/link";
import { useState } from "react";
import { PackageOpen, Search, ShoppingCart, Tags, Users } from "lucide-react";
import type { DashboardData } from "@/lib/api/dashboard";
import { formatDateTime, formatEuro, formatNumber } from "./format";
import { Card, Empty, StateTag, Thumb } from "./ui";
import css from "./dashboard.module.css";

type Sales = NonNullable<DashboardData["sales"]>;

const GAUGE_TICKS = 41;

/** How far this period has got towards the revenue of the one before: the shop's own target. */
export function PaceGauge({ current, previous }: { current: number; previous: number }) {
  const ratio = previous ? current / previous : 0;
  const lit = Math.round(Math.min(1, ratio) * GAUGE_TICKS);
  const beaten = previous > 0 && current >= previous;
  return (
    <Card title="Cap à dépasser" className={css.side}>
      <div className={css.gauge}>
        <svg viewBox="0 0 220 120" width="100%" aria-hidden="true">
          {Array.from({ length: GAUGE_TICKS }, (_, index) => {
            const angle = Math.PI * (1 - index / (GAUGE_TICKS - 1));
            const at = (radius: number) => [110 + radius * Math.cos(angle), 112 - radius * Math.sin(angle)];
            const [x1, y1] = at(74);
            const [x2, y2] = at(103);
            return <line key={index} x1={x1} y1={y1} x2={x2} y2={y2} className={`${css.tick} ${index < lit ? (beaten ? css.tickBeyond : css.tickOn) : ""}`} />;
          })}
        </svg>
        <div className={css.gaugeCenter}>
          <p className={css.gaugeValue}>{previous ? `${Math.round(ratio * 100)} %` : "–"}</p>
        </div>
      </div>
      <p className={css.note} style={{ textAlign: "center" }}>
        {!previous
          ? "La période précédente n’a pas de ventes : le cap apparaîtra ensuite."
          : beaten
            ? `Cap franchi de ${formatEuro(current - previous)}.`
            : `Encore ${formatEuro(previous - current)} pour égaler la période précédente.`}
      </p>
      <dl className={css.pair}>
        <div>
          <dt>À égaler</dt>
          <dd>{formatEuro(previous)}</dd>
        </div>
        <div>
          <dt>Réalisé</dt>
          <dd>{formatEuro(current)}</dd>
        </div>
      </dl>
    </Card>
  );
}

const PAYMENT_STATUS: Record<string, string> = { En_attente: "En attente", "Payé": "Payée", "échoué": "Échec" };

export function OrdersTable({ rows }: { rows: Sales["recentOrders"] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const needle = query.trim().toLowerCase();
  const statuses = [...new Set(rows.map((row) => row.status))];
  const visible = rows.filter(
    (row) => (!status || row.status === status) && (!needle || `${row.reference ?? row.id} ${row.customer} ${row.items.title ?? ""}`.toLowerCase().includes(needle)),
  );

  return (
    <Card
      title="Dernières commandes"
      href="/admin_ben/orders"
      className={css.wide}
      actions={
        rows.length > 0 && (
          <div className={css.filters} style={{ marginLeft: "auto" }}>
            <label className={css.search}>
              <Search size={16} aria-hidden="true" />
              <span className={css.srOnly}>Rechercher une commande</span>
              <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher" />
            </label>
            <select className={css.select} aria-label="Filtrer par statut" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Tous les statuts</option>
              {statuses.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </div>
        )
      }
    >
      {visible.length ? (
        <div className={css.scroll}>
          <table className={css.orders}>
            <thead>
              <tr>
                <th>Commande</th>
                <th>Articles</th>
                <th>Client</th>
                <th>Statut</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((order) => (
                <tr key={order.id}>
                  <td>
                    <Link href={`/admin_ben/orders/${order.id}`} className={`${css.textLink} ${css.strong}`}>
                      {order.reference ?? `#${order.id.slice(-6).toUpperCase()}`}
                    </Link>
                    <div className={css.note}>{formatDateTime(order.createdAt)}</div>
                  </td>
                  <td>
                    <div className={css.row}>
                      <Thumb src={order.items.image} />
                      <div style={{ maxWidth: 190 }}>
                        <p className={css.truncate} title={order.items.title ?? undefined}>
                          {order.items.title ?? "Sans article"}
                        </p>
                        {order.items.count > 1 && <p className={css.note}>et {order.items.count - 1} autre(s)</p>}
                      </div>
                    </div>
                  </td>
                  <td>
                    <p className={css.truncate} style={{ maxWidth: 150 }}>
                      {order.customer}
                    </p>
                    <p className={css.note}>{PAYMENT_STATUS[order.paymentStatus] ?? order.paymentStatus}</p>
                  </td>
                  <td>
                    <StateTag name={order.status} color={order.statusColor} />
                  </td>
                  <td>{formatEuro(order.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty icon={ShoppingCart}>{rows.length ? "Aucune commande ne correspond à ce filtre." : "Votre prochaine commande s’affichera ici."}</Empty>
      )}
    </Card>
  );
}

const OUTCOMES = [
  ["done", "Abouties", "var(--teal)"],
  ["open", "En cours", "var(--brass)"],
  ["lost", "Perdues", "var(--red)"],
] as const;
const BAR_COUNT = 48;

export function OutcomesPanel({ outcomes, products }: { outcomes: Sales["outcomes"]; products: Sales["topProducts"] }) {
  const total = outcomes.done + outcomes.open + outcomes.lost;
  // The bar a position falls into, from the running share of each outcome.
  const colorAt = (index: number) => {
    const position = ((index + 0.5) / BAR_COUNT) * total;
    let running = 0;
    return OUTCOMES.find(([key]) => (running += outcomes[key]) >= position)?.[2];
  };

  return (
    <Card title="Où en sont les ventes" className={css.side}>
      <dl className={css.outcomes}>
        {OUTCOMES.map(([key, label, color]) => (
          <div key={key}>
            <dt>
              <i style={{ background: color }} aria-hidden="true" />
              {label}
            </dt>
            <dd>{total ? `${Math.round((outcomes[key] / total) * 100)} %` : "–"}</dd>
            <p className={css.note}>{formatNumber(outcomes[key])} cde</p>
          </div>
        ))}
      </dl>
      <div className={css.ticks} aria-hidden="true">
        {Array.from({ length: BAR_COUNT }, (_, index) => (
          <i key={index} style={total ? { background: colorAt(index) } : undefined} />
        ))}
      </div>
      <h3 className={css.strong}>Meilleures ventes</h3>
      {products.length ? (
        <ol className={css.list}>
          {products.slice(0, 4).map((product) => (
            <li key={product.id} className={css.row}>
              <Thumb src={product.image} />
              <div className={css.rowMain}>
                <Link href={`/admin_ben/products/add_product?id=${product.id}`} className={`${css.textLink} ${css.truncate}`} style={{ display: "block" }} title={product.title}>
                  {product.title}
                </Link>
                <p className={css.note}>{formatNumber(product.quantity)} vendu(s)</p>
              </div>
              <span className={css.rowEnd}>{formatEuro(product.revenue)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <Empty icon={PackageOpen}>Aucun article vendu sur cette période.</Empty>
      )}
    </Card>
  );
}

const SPOOLS = ["var(--blue)", "var(--red)", "var(--brass)", "var(--teal)"];

export function CategoryRing({ rows, className }: { rows: Sales["byCategory"]; className: string }) {
  const total = rows.reduce((sum, row) => sum + row.revenue, 0);
  const lengths = rows.map((row) => (total ? (row.revenue / total) * 100 : 0));

  return (
    <Card title="Ventes par catégorie" className={className}>
      <div className={css.ring}>
        <svg viewBox="0 0 42 42" width="168" height="168" aria-hidden="true">
          <circle cx="21" cy="21" r="17" fill="none" stroke="var(--wash)" strokeWidth="6" />
          {rows.map((row, index) => (
            <circle
              key={row.name}
              cx="21"
              cy="21"
              r="17"
              fill="none"
              stroke={SPOOLS[index % SPOOLS.length]}
              strokeWidth="6"
              pathLength={100}
              // 0.8 of gap keeps neighbouring slices apart.
              strokeDasharray={`${Math.max(0.5, lengths[index] - 0.8)} 100`}
              strokeDashoffset={-lengths.slice(0, index).reduce((sum, length) => sum + length, 0)}
              transform="rotate(-90 21 21)"
            />
          ))}
        </svg>
        <div className={css.ringCenter}>
          <span className={css.note}>Articles vendus</span>
          <strong>{formatEuro(total)}</strong>
        </div>
      </div>
      {rows.length ? (
        <ul className={css.list}>
          {rows.map((row, index) => (
            <li key={row.name} className={css.row}>
              <i className={css.key} style={{ background: SPOOLS[index % SPOOLS.length] }} aria-hidden="true" />
              <span className={`${css.rowMain} ${css.truncate}`}>{row.name}</span>
              <span className={css.rowEnd}>{formatEuro(row.revenue)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon={Tags}>Les catégories vendues apparaîtront ici.</Empty>
      )}
    </Card>
  );
}

export function PaymentPanel({ rows, className }: { rows: Sales["byPayment"]; className: string }) {
  const total = rows.reduce((sum, row) => sum + row.revenue, 0);
  return (
    <Card title="Moyens de paiement" className={className}>
      {rows.length ? (
        <ul className={css.list}>
          {rows.map((row) => (
            <li key={row.name}>
              <div className={css.row}>
                <span className={`${css.rowMain} ${css.truncate}`}>{row.name}</span>
                <span className={css.rowEnd}>{formatEuro(row.revenue)}</span>
              </div>
              <div className={css.meter} aria-hidden="true">
                <i style={{ width: `${total ? (row.revenue / total) * 100 : 0}%` }} />
              </div>
              <p className={css.note}>{formatNumber(row.count)} commande(s)</p>
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon={ShoppingCart}>Aucun paiement sur cette période.</Empty>
      )}
    </Card>
  );
}

export function TopCustomersPanel({ rows, className }: { rows: NonNullable<Sales["topCustomers"]>; className: string }) {
  return (
    <Card title="Meilleurs clients" href="/admin_ben/clients" className={className}>
      {rows.length ? (
        <ol className={css.list}>
          {rows.map((customer) => (
            <li key={customer.id} className={css.row}>
              <div className={css.rowMain}>
                <p className={`${css.truncate} ${css.strong}`}>{customer.name}</p>
                <p className={css.note}>{formatNumber(customer.orders)} commande(s)</p>
              </div>
              <span className={css.rowEnd}>{formatEuro(customer.revenue)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <Empty icon={Users}>Aucun client acheteur sur cette période.</Empty>
      )}
    </Card>
  );
}

export function AbandonedCartsPanel({ carts, className }: { carts: Sales["abandonedCarts"]; className: string }) {
  const rate = carts.total ? Math.round((carts.converted / carts.total) * 100) : 0;
  return (
    <Card title="Paniers abandonnés" id="paniers" href="/admin_ben/orders?tab=paniers" className={className}>
      <p className={css.note}>
        {carts.total
          ? `Sur la période : ${formatNumber(carts.total)} panier(s), dont ${formatNumber(carts.converted)} commandé(s), soit ${rate} %.`
          : "Un panier est abandonné après 30 minutes sans commande."}
      </p>
      {carts.recent.length ? (
        <ul className={css.list}>
          {carts.recent.map((cart) => (
            <li key={cart.id} className={css.row}>
              <Thumb src={cart.image} />
              <div className={css.rowMain}>
                <p className={`${css.truncate} ${css.strong}`}>{cart.name || cart.email || cart.phone || "Visiteur anonyme"}</p>
                <p className={`${css.truncate} ${css.note}`} title={cart.title ?? undefined}>
                  {cart.title ?? "Panier"}
                  {cart.otherLines > 0 && ` et ${cart.otherLines} autre(s)`}
                </p>
                <p className={`${css.truncate} ${css.note}`}>
                  {cart.phone && (
                    <a href={`tel:${cart.phone}`} className={css.more}>
                      {cart.phone}
                    </a>
                  )}
                  {cart.phone && cart.email && " "}
                  {cart.email && (
                    <a href={`mailto:${cart.email}`} className={css.more}>
                      {cart.email}
                    </a>
                  )}
                  {!cart.phone && !cart.email && "Aucun contact laissé"}
                </p>
              </div>
              <div className={css.rowEnd}>
                <p className={css.strong}>{formatEuro(cart.total)}</p>
                <p className={css.note}>{formatDateTime(cart.leftAt)}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon={ShoppingCart}>Aucun panier abandonné pour l’instant.</Empty>
      )}
    </Card>
  );
}
