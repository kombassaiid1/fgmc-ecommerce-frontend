import type { eventWithTime } from "@rrweb/types";

export type Device = "desktop" | "tablet" | "mobile";

export type Visit = {
  id: string;
  startedAt: string;
  lastSeenAt: string;
  country: string | null;
  city: string | null;
  lat: number | null;
  lon: number | null;
  device: Device;
  browser: string | null;
  os: string | null;
  source: string;
  campaign: string | null;
  entryPath: string;
  currentPath: string;
  pageViews: number;
  clicks: number;
  replayBytes: number;
  ordered: boolean;
};

export type ActiveCart = {
  id: string;
  number: number;
  name: string | null;
  itemCount: number;
  total: number;
  updatedAt: string;
  items: { title: string; image: string | null; quantity: number }[];
};

export type Live = { visitors: Visit[]; minutes: number[]; today: { visits: number; pageViews: number }; carts: ActiveCart[] };
export type Tally = { name: string; count: number }[];
export type Place = { lat: number; lon: number; city: string | null; country: string | null; count: number; orders: number };
export type Overview = {
  visits: number;
  visitors: number;
  pageViews: number;
  averageSeconds: number;
  bounceRate: number;
  countries: Tally;
  sources: Tally;
  campaigns: Tally;
  devices: Tally;
  entryPages: Tally;
  places: Place[];
};
export type HeatClick = { selector: string; rx: number; ry: number; x: number; y: number; label: string | null; rage: boolean; dead: boolean };
export type Heatmap = { views: number; clicks: HeatClick[]; scroll: number[] };
export type Replay = { tabId: string; cursor: number; more: boolean; events: eventWithTime[] };

async function get<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined) search.set(key, String(value));
  const query = search.size ? `?${search}` : "";
  const response = await fetch(`/frontend-api/admin/analytics/${path}${query}`, { cache: "no-store" });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? "Chargement impossible.");
  }
  return response.json() as Promise<T>;
}

export const analyticsApi = {
  live: () => get<Live>("live"),
  overview: (days: number) => get<Overview>("overview", { days }),
  pages: (days: number) => get<{ path: string; views: number }[]>("pages", { days }),
  heatmap: (path: string, device: Device, days: number) => get<Heatmap>("heatmap", { path, device, days }),
  sessions: (days: number) => get<(Visit & { online: boolean })[]>("sessions", { days }),
  replay: (id: string, after: number, tabId?: string) => get<Replay>(`sessions/${id}/replay`, { after, tabId }),
};
