export type DashboardRange = "today" | "7d" | "30d" | "90d" | "12m";

export type SalesSummary = { revenue: number; orders: number; averageOrderValue: number; lostRate: number };
export type SeriesPoint = { date: string; revenue: number; orders: number };

/** A block is null when the employee's role does not give access to that area. */
export type DashboardData = {
  range: DashboardRange;
  period: { from: string; to: string; granularity: "hour" | "day" | "month" };
  generatedAt: string;
  sales: {
    current: SalesSummary;
    previous: SalesSummary;
    series: SeriesPoint[];
    previousSeries: SeriesPoint[];
    outcomes: { done: number; open: number; lost: number };
    byCategory: Array<{ name: string; revenue: number }>;
    refunds: { count: number; amount: number };
    todo: { pending: number; toShip: number; pendingPayments: number; abandonedCarts: number };
    byStatus: Array<{ key: string; name: string; color: string; count: number }>;
    byPayment: Array<{ name: string; count: number; revenue: number }>;
    topProducts: Array<{ id: string; title: string; image: string | null; quantity: number; revenue: number }>;
    topCustomers: Array<{ id: string; name: string; orders: number; revenue: number }> | null;
    recentOrders: Array<{
      id: string;
      items: { count: number; title: string | null; image: string | null };
      reference: string | null;
      customer: string;
      total: number;
      status: string;
      statusColor: string;
      paymentStatus: string;
      createdAt: string;
    }>;
    abandonedCarts: {
      total: number;
      converted: number;
      recent: Array<{
        id: string;
        name: string | null;
        email: string | null;
        phone: string | null;
        title: string | null;
        image: string | null;
        otherLines: number;
        itemCount: number;
        total: number;
        leftAt: string;
      }>;
    };
  } | null;
  customers: {
    total: number;
    new: number;
    previousNew: number;
    unreadMessages: number;
    messages: Array<{ id: string; name: string; subject: string | null; excerpt: string; isRead: boolean; createdAt: string }>;
  } | null;
  reviews: {
    waiting: number;
    latest: Array<{ id: string; name: string; rating: number; excerpt: string; product: string; createdAt: string }>;
  } | null;
  catalog: {
    total: number;
    published: number;
    drafts: number;
    withoutImage: number;
    outOfStock: number;
    lowStock: number;
    lowStockProducts: Array<{ id: string; title: string; sku: string; image: string | null; quantity: number }>;
  } | null;
};

export async function getDashboard(range: DashboardRange, signal?: AbortSignal): Promise<DashboardData> {
  const response = await fetch(`/frontend-api/admin/dashboard?range=${range}`, { cache: "no-store", signal });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(typeof data?.message === "string" ? data.message : "Impossible de charger le tableau de bord.");
  }
  return data as DashboardData;
}
