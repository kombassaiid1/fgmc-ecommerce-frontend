import type { DashboardData } from "@/lib/api/dashboard";

/** The sales of the period as a CSV that French Excel opens directly (semicolons, decimal commas). */
export function downloadSalesReport(data: DashboardData) {
  const sales = data.sales;
  if (!sales) return;
  const amount = (value: number) => value.toFixed(2).replace(".", ",");
  const rows = [
    ["Chiffre d’affaires", amount(sales.current.revenue)],
    ["Commandes", String(sales.current.orders)],
    ["Panier moyen", amount(sales.current.averageOrderValue)],
    ["Remboursements", amount(sales.refunds.amount)],
    [],
    ["Période", "Chiffre d’affaires", "Commandes"],
    ...sales.series.map((point) => [point.date, amount(point.revenue), String(point.orders)]),
  ];
  const blob = new Blob(["﻿" + rows.map((row) => row.join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `ventes-${data.range}-${data.generatedAt.slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}
