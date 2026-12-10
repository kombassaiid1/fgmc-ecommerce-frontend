export type OrderCarrierOptions = {
  currentCarrierId: string | null;
  currentFeeTtc: number;
  mobile: string | null;
  options: Array<{ carrierId: string; name: string; total: number | null; needsMobile: boolean; needsRelay: boolean }>;
};

async function request<T>(path: string, init: RequestInit, fallback: string): Promise<T> {
  const response = await fetch(`/frontend-api/admin/orders/${path}`, { cache: "no-store", ...init });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(Array.isArray(data?.message) ? data.message.join(" ") : data?.message || fallback);
  return data as T;
}

export function getOrderCarriers(id: string) {
  return request<OrderCarrierOptions>(`${encodeURIComponent(id)}/carriers`, {}, "Impossible de charger les transporteurs.");
}

export function changeOrderCarrier(id: string, change: { carrierId: string; feeTtc: number; mobile?: string }) {
  return request<{ total: number; deliveryFee: number }>(
    `${encodeURIComponent(id)}/carrier`,
    { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) },
    "Le transporteur n’a pas pu être changé.",
  );
}
