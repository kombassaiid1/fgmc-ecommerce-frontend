"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Ban, Check, Download, Package, Plus, Receipt, RefreshCw, Undo2, UserPlus } from "lucide-react";

import { useAdminSession } from "@/components/admin/admin-session";
import { getDashboard, type DashboardData, type DashboardRange } from "@/lib/api/dashboard";
import { can } from "@/lib/permissions";
import css from "./dashboard/dashboard.module.css";
import { downloadSalesReport } from "./dashboard/export";
import { formatDateTime, formatEuro, formatNumber } from "./dashboard/format";
import {
  AbandonedCartsPanel,
  CategoryRing,
  OrdersTable,
  OutcomesPanel,
  PaceGauge,
  PaymentPanel,
  TopCustomersPanel,
} from "./dashboard/sales-panels";
import { CatalogPanel, MessagesPanel, ReviewsPanel } from "./dashboard/shop-panels";
import { StitchChart } from "./dashboard/stitch-chart";
import { Trend } from "./dashboard/ui";

const RANGES: Array<[DashboardRange, string]> = [
  ["today", "Aujourd’hui"],
  ["7d", "7 jours"],
  ["30d", "30 jours"],
  ["90d", "90 jours"],
  ["12m", "12 mois"],
];
const REFRESH_MS = 60_000;

// `quiet`: background housekeeping, not something a customer is waiting on.
type Task = { label: string; count: number; href: string; quiet?: boolean };

function tasksFrom({ sales, customers, reviews, catalog }: DashboardData): Task[] {
  const tasks: Task[] = [];
  if (sales) {
    tasks.push(
      { label: "commandes en cours", count: sales.todo.pending, href: "/admin_ben/orders" },
      { label: "payées à expédier", count: sales.todo.toShip, href: "/admin_ben/orders" },
      { label: "paiements en attente", count: sales.todo.pendingPayments, href: "/admin_ben/orders" },
      { label: "paniers à relancer", count: sales.todo.abandonedCarts, href: "/admin_ben/orders?tab=paniers" },
    );
  }
  if (customers) tasks.push({ label: "messages non lus", count: customers.unreadMessages, href: "/admin_ben/messages" });
  if (reviews) tasks.push({ label: "avis à modérer", count: reviews.waiting, href: "/admin_ben/reviews" });
  if (catalog) {
    tasks.push(
      { label: "produits en rupture", count: catalog.outOfStock, href: "/admin_ben/products", quiet: true },
      { label: "produits en stock faible", count: catalog.lowStock, href: "#catalogue", quiet: true },
    );
  }
  return tasks.filter((task) => task.count > 0);
}

const shortDay = (value: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));

export default function AdminDashboardPage() {
  const session = useAdminSession();
  const permissions = session.permissions;
  const [range, setRange] = useState<DashboardRange>("30d");
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ data: DashboardData | null; error: string | null; key: string }>({ data: null, error: null, key: "" });

  const requestKey = `${range}:${reload}`;
  const loading = result.key !== requestKey;
  const { data, error } = result;

  useEffect(() => {
    const controller = new AbortController();
    getDashboard(range, controller.signal)
      .then((next) => setResult({ data: next, error: null, key: requestKey }))
      .catch((reason: Error) => {
        if (controller.signal.aborted) return;
        // Keep the last figures on screen when a refresh fails.
        setResult((previous) => ({ data: previous.data, error: reason.message, key: requestKey }));
      });
    return () => controller.abort();
  }, [range, requestKey]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setReload((value) => value + 1);
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  const tasks = data ? tasksFrom(data) : [];
  const sales = data?.sales;
  const customers = data?.customers;
  const period = data ? `Du ${shortDay(data.period.from)} au ${shortDay(data.period.to)}, mis à jour le ${formatDateTime(data.generatedAt)}` : "Activité de la boutique";

  return (
    <div className={css.board}>
      <header className={`${css.top} ${css.full}`}>
        <div>
          <h1 className={css.greeting}>{session.name ? `Bonjour ${session.name}` : "Bonjour"}</h1>
          <p className={css.sub}>{period}</p>
        </div>
        <div className={css.controls}>
          <div role="group" aria-label="Période analysée" className={css.segmented}>
            {RANGES.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={range === key} onClick={() => setRange(key)} className={css.segment}>
                {label}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setReload((value) => value + 1)} disabled={loading} className={css.button} aria-label="Actualiser" title="Actualiser">
            <RefreshCw size={16} className={loading ? css.spin : undefined} aria-hidden="true" />
          </button>
          {sales && data && (
            <button type="button" className={css.button} onClick={() => downloadSalesReport(data)}>
              <Download size={16} aria-hidden="true" />
              Exporter
            </button>
          )}
          {can(permissions, "products.edit") && (
            <Link href="/admin_ben/products/add_product" className={`${css.button} ${css.buttonPrimary}`}>
              <Plus size={16} aria-hidden="true" />
              Nouveau produit
            </Link>
          )}
        </div>
      </header>

      {error && (
        <div role="alert" className={`${css.alert} ${css.full}`}>
          <span>{error}</span>
          <button type="button" onClick={() => setReload((value) => value + 1)} className={css.button}>
            Réessayer
          </button>
        </div>
      )}

      {!data && !error && (
        <>
          <p role="status" className={css.srOnly}>
            Chargement du tableau de bord…
          </p>
          <div className={`${css.skeleton} ${css.wide}`} />
          <div className={`${css.skeleton} ${css.side}`} />
          <div className={`${css.skeleton} ${css.full}`} />
        </>
      )}

      {data && (
        // display: contents keeps every block on the board's own grid.
        <div aria-busy={data.range !== range} style={{ display: "contents" }}>
          {tasks.length > 0 ? (
            <nav aria-label="À traiter" className={`${css.todo} ${css.full}`}>
              <h2 className={css.todoTitle}>À traiter</h2>
              {tasks.map((task) => (
                <Link key={task.label} href={task.href} className={`${css.chip} ${task.quiet ? css.chipQuiet : ""}`}>
                  <span className={css.chipCount}>{formatNumber(task.count)}</span>
                  {task.label}
                </Link>
              ))}
            </nav>
          ) : (
            <p className={`${css.clear} ${css.full}`}>
              <Check size={16} aria-hidden="true" />
              Rien à traiter pour le moment.
            </p>
          )}

          {sales && (
            <>
              <StitchChart
                series={sales.series}
                previousSeries={sales.previousSeries}
                totals={{
                  revenue: { current: sales.current.revenue, previous: sales.previous.revenue },
                  orders: { current: sales.current.orders, previous: sales.previous.orders },
                }}
              />
              <PaceGauge current={sales.current.revenue} previous={sales.previous.revenue} />
            </>
          )}

          {(sales || customers) && (
            <div className={`${css.strip} ${css.full}`}>
              {sales && (
                <>
                  <Figure label="Commandes" icon={Package} value={formatNumber(sales.current.orders)}>
                    <Trend current={sales.current.orders} previous={sales.previous.orders} />
                  </Figure>
                  <Figure label="Panier moyen" icon={Receipt} value={formatEuro(sales.current.averageOrderValue)}>
                    <Trend current={sales.current.averageOrderValue} previous={sales.previous.averageOrderValue} />
                  </Figure>
                </>
              )}
              {customers && (
                <Figure label="Nouveaux clients" icon={UserPlus} value={formatNumber(customers.new)}>
                  <Trend current={customers.new} previous={customers.previousNew} />
                </Figure>
              )}
              {sales && (
                <>
                  <Figure label="Annulations et retours" icon={Ban} value={`${formatNumber(sales.current.lostRate)} %`}>
                    <Trend current={sales.current.lostRate} previous={sales.previous.lostRate} lowerIsBetter />
                  </Figure>
                  <Figure label="Remboursements" icon={Undo2} value={formatEuro(sales.refunds.amount)}>
                    <span className={css.note}>{formatNumber(sales.refunds.count)} sur la période</span>
                  </Figure>
                </>
              )}
            </div>
          )}

          {sales && (
            <>
              <OrdersTable rows={sales.recentOrders} />
              <OutcomesPanel outcomes={sales.outcomes} products={sales.topProducts} />
              <CategoryRing rows={sales.byCategory} className={`${css.side} ${css.half}`} />
            </>
          )}
          {data.catalog && <CatalogPanel catalog={data.catalog} className={`${css.side} ${css.half}`} />}
          {sales && (
            <>
              <AbandonedCartsPanel carts={sales.abandonedCarts} className={`${css.side} ${css.half}`} />
              <PaymentPanel rows={sales.byPayment} className={`${css.side} ${css.half}`} />
              {sales.topCustomers && <TopCustomersPanel rows={sales.topCustomers} className={`${css.side} ${css.half}`} />}
            </>
          )}
          {customers && <MessagesPanel messages={customers.messages} className={`${css.side} ${css.half}`} />}
          {data.reviews && <ReviewsPanel reviews={data.reviews} className={`${css.side} ${css.half}`} />}
        </div>
      )}
    </div>
  );
}

function Figure({ label, value, icon: Icon, children }: { label: string; value: string; icon: typeof Package; children: React.ReactNode }) {
  return (
    <div className={css.figure}>
      <span className={css.figureLabel}>
        <Icon size={16} aria-hidden="true" />
        {label}
      </span>
      <p className={css.figureValue}>{value}</p>
      <div>{children}</div>
    </div>
  );
}
